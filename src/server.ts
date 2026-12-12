// -*- coding: utf-8 -*-
/** @module helper */
'use strict'
/* !
    region header
    Copyright Torben Sickert (info["~at~"]tsickert.com) 16.12.2012

    License
    -------

    This library written by Torben Sickert stands under a creative commons
    naming 4.0 international license.
    See https://creativecommons.org/licenses/by/4.0/deed.de
    endregion
*/
// region imports
import type {ChildProcess} from 'child_process'
import type {
    Mapping,
    PlainObject,
    ProcessCloseCallback,
    ProcessCloseReason,
    ProcessErrorCallback,
    SecondParameter
} from 'clientnode'
import type {Express} from 'express-serve-static-core'
import type {
    IncomingMessage as IncomingHTTPMessage,
    Server as HTTPServer,
    ServerResponse as HTTP1ServerResponse
} from 'http'

import type {
    BinaryRunner,
    ChangesResponse,
    ChangesResponseChange,
    Configuration,
    Connection,
    Connector,
    CoreConfiguration,
    Document,
    FindResponse,
    FindRequest,
    InPlaceRunner,
    SecuritySettings,
    Services,
    State,
    UserContext, InitializeExpressPouchDBStateData, LocalDatabaseConfiguration
} from './type'

import {spawn as spawnChildProcess} from 'child_process'
import {
    checkReachability,
    checkUnreachability,
    CLOSE_EVENT_NAMES,
    getProcessCloseHandler,
    globalContext,
    Logger
} from 'clientnode'
import {jsonParser, sendError, sendJSON} from 'express-pouchdb/lib/utils.js'
import {mkdirpSync as makeDirectorPathSync} from 'mkdirp'
import nodeFetch from 'node-fetch'
import {createHash, pbkdf2, timingSafeEqual} from 'crypto'
import {mkdir, writeFile} from 'fs/promises'
import {dirname, resolve} from 'path'

import {authorize} from './databaseHelper'
import {
    determineModelRolesMapping,
    getEffectiveURL,
    initializeConnection,
    waitWithTimeout
} from './helper'
// endregion
globalContext.fetch = nodeFetch as unknown as typeof fetch

export const log = new Logger({name: 'web-node.couchdb.server'})
// region functions
/**
 * Determines whether given password matches the credentials stored in given
 * user document (as created by CouchDB or "pouchdb-auth").
 * @param userDocument - Document from the "_users" database.
 * @param userDocument.derived_key - Hex encoded derived password key.
 * @param userDocument.iterations - Number of "pbkdf2" iterations.
 * @param userDocument.password_scheme - Used hashing scheme.
 * @param userDocument.password_sha - Hex encoded "simple" scheme hash.
 * @param userDocument.pbkdf2_prf - Pseudo random function used by "pbkdf2".
 * @param userDocument.salt - Salt used for hashing.
 * @param password - Password to check.
 * @returns Promise resolving to a boolean indicating whether the password
 * matches. Resolves to "null" if stored credentials are missing or use an
 * unknown scheme.
 */
export const isMatchingPassword = async (
    userDocument: {
        derived_key?: string
        iterations?: number
        password_scheme?: string
        password_sha?: string
        pbkdf2_prf?: string
        salt?: string
    },
    password: string
): Promise<boolean | null> => {
    const {salt} = userDocument
    if (typeof salt !== 'string')
        return null

    let expectedKey: string | undefined
    let givenKey: Buffer
    if (userDocument.password_scheme === 'pbkdf2') {
        expectedKey = userDocument.derived_key
        if (
            typeof expectedKey !== 'string' ||
            typeof userDocument.iterations !== 'number'
        )
            return null

        const iterations = userDocument.iterations
        const keyLength = expectedKey.length / 2
        try {
            givenKey = await new Promise<Buffer>((resolve, reject) => {
                pbkdf2(
                    password,
                    salt,
                    iterations,
                    keyLength,
                    userDocument.pbkdf2_prf ?? 'sha1',
                    (error: Error | null, key: Buffer) => {
                        if (error)
                            reject(error)
                        else
                            resolve(key)
                    }
                )
            })
        } catch {
            // NOTE: Unknown pseudo random functions can not be checked.
            return null
        }
    } else if (userDocument.password_scheme === 'simple') {
        expectedKey = userDocument.password_sha
        if (typeof expectedKey !== 'string')
            return null

        givenKey = createHash('sha1').update(password + salt).digest()
    } else
        return null

    const expectedBuffer = Buffer.from(expectedKey, 'hex')

    return (
        expectedBuffer.length === givenKey.length &&
        timingSafeEqual(
            new Uint8Array(expectedBuffer), new Uint8Array(givenKey)
        )
    )
}
/**
 * Initializes an express instance connected with pouchdb.
 * @param name - Instance name.
 * @param state - Application state.
 * @param connector - Database connector instance.
 * @param configuration - Couchdb configuration object.
 * @param runnerConfiguration - Couchdb runner configuration object.
 * @param pluginAPI - Plugin API to call plugin hooks.
 * @param expressUtilities - Optional express related utilities.
 * @returns A promise resolving to the wrapping express instance and pouchdb's
 * express instance.
 */
export const initializeExpress = async (
    name: string,
    state: State,
    connector: Connector,
    configuration: CoreConfiguration,
    runnerConfiguration: LocalDatabaseConfiguration,
    pluginAPI: State['pluginAPI'],
    expressUtilities?: (typeof import('./loadExpress'))['default']
): Promise<{
    expressInstance: Express
    expressPouchDBInstance: Express
}> => {
    void log.info(`Couchdb runner is in-place with: "${name}".`)

    const specialNames = configuration.model.property.name.special

    // eslint-disable-next-line camelcase
    const testConnector = new connector('', {skip_setup: true})
    const isInMemory =
        (testConnector as unknown as {adapter: string}).adapter === 'memory'
    await testConnector.close()

    const {
        express,
        expressPouchDB,
        allDocs,
        changes,
        compact,
        revsDiff,
        security,
        viewCleanup,
        tempViews,
        find,
        views,
        ddocInfo,
        show,
        list,
        update,
        attachments,
        documents,
        validation,
        notFoundError
    } = expressUtilities ??
        /*
            NOTE: Depending on target environment module wrapper might differs
            and we have to normalize here.
        */
        ((
            module: typeof import('./loadExpress')['default']
        ): typeof import('./loadExpress')['default'] =>
            (module as
                unknown as
                {default?: typeof import('./loadExpress')['default']}
            ).default ||
            module
        )(
            (await import(
                /* webpackChunkName: "loadExpress" */
                './loadExpress.js'
            )).default
        )

    const expressInstance: Express = express()
    /*
        These routes take many remaining paths (fallback). We will add these
        manually after custom routes have been added.
    */

    /*
        We have to overwrite to apply read right authorization on property
        level:

        'routes/all-docs',
        'routes/changes',
        'routes/find',
        'routes/attachments',
        'routes/documents',
    */
    const routesToPostpone = [
        [
            ['routes/all-docs', allDocs],
            ['routes/changes', changes],
            ['routes/compact', compact],
            ['routes/revs-diff', revsDiff],
            ['routes/security', security],
            ['routes/view-cleanup', viewCleanup],
            ['routes/temp-views', tempViews]
        ],
        [
            ['routes/find', find],
            ['routes/views', views],
            ['routes/ddoc-info', ddocInfo],
            ['routes/show', show],
            ['routes/list', list],
            ['routes/update', update]
        ],
        [
            ['routes/attachments', attachments]
        ],
        [
            ['routes/documents', documents],
            ['validation', validation],
            ['routes/404', notFoundError]
        ]
    ]
    const expressPouchDBInstance: Express =
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        expressPouchDB(
            connector,
            {
                ...runnerConfiguration,
                overrideMode: {
                    exclude: ([] as typeof routesToPostpone[0])
                        .concat(...routesToPostpone)
                        .map(([name]) => name as string)
                },
                inMemoryConfig: isInMemory
            }
        )

    // routes/all-docs
    expressPouchDBInstance.all(
        '/:db/_all_docs',
        jsonParser,
        async (
            givenRequest: IncomingHTTPMessage,
            response: HTTP1ServerResponse,
            next
        ) => {
            const request = givenRequest as (
                IncomingHTTPMessage &
                {
                    body: PlainObject
                    couchSession: {userCtx: Partial<UserContext>}
                    couchSecurityObj: Partial<SecuritySettings>
                    query: Mapping
                }
                )
            const options = {...request.body, ...request.query}

            if (!options.include_docs) {
                next()
                return
            }

            try {
                const result = await (
                    request as unknown as {db: PouchDB.Database}
                ).db.allDocs(options)
                // authorize documents
                const modelRolesMapping =
                    determineModelRolesMapping(configuration.model)

                for (const row of result.rows) {
                    /*
                        NOTE: Missing or deleted documents (requested by key)
                        come without document content.
                    */
                    if (!row.doc)
                        continue

                    try {
                        authorize(
                            row.doc as unknown as Partial<Document>,
                            null,
                            request.couchSession.userCtx,
                            request.couchSecurityObj,
                            modelRolesMapping,
                            true,
                            specialNames
                        )
                    } catch (error) {
                        sendError(response, error, 403)
                        return
                    }
                }
                // endregion
                sendJSON(response, 200, result)
            } catch (error) {
                sendError(response, error, 400)
            }
        }
    )
    // routes/changes
    /**
     * Middleware wrapping the database's changes method for the current
     * request to remove documents (and add an authorization error instead) the
     * current user is not allowed to read.
     * @param givenRequest - Incoming request.
     * @param _response - Unused response.
     * @param next - Callback to run the next middleware.
     */
    const authorizedChanges = ((
        givenRequest: IncomingHTTPMessage,
        _response: HTTP1ServerResponse,
        next
    ) => {
        const request = givenRequest as (
            IncomingHTTPMessage &
            {
                body: PlainObject
                couchSession: {userCtx: Partial<UserContext>}
                couchSecurityObj: Partial<SecuritySettings>
                db: Connection
                query: Mapping
            }
            )
        const options = {...request.body, ...request.query}

        /*
            NOTE: Needed workaround to allow changes implementation to set query
            params on its own.
        */
        Object.defineProperty(request, 'query', {
            value: {...request.query},
            writable: true,
            configurable: true,
            enumerable: true
        })

        if (!options.include_docs) {
            next()
            return
        }

        const modelRolesMapping =
            determineModelRolesMapping(configuration.model)

        /**
         * Authorizes reading given changed document for the current user.
         * @param document - Changed document.
         * @returns "true" if authorized, throws otherwise.
         */
        const authorizeChange = (document: ChangesResponseChange['doc']) =>
            authorize(
                document as Document,
                null,
                request.couchSession.userCtx,
                request.couchSecurityObj,
                modelRolesMapping,
                true,
                specialNames
            )

        const database: Connection = request.db
        const nativeChanges = database.changes.bind(database)
        const changes = ((...parameters: Array<unknown>) => {
            const result = (
                nativeChanges as
                    (...parameter: Array<unknown>) =>
                        EventEmitter | Promise<ChangesResponse> | undefined
            )(...parameters)
            if (result)
                if ((result as Partial<EventEmitter>).on)
                    (result as EventEmitter).on(
                        'change',
                        (change: ChangesResponseChange) => {
                            if (change.doc)
                                try {
                                    authorizeChange(change.doc)
                                } catch (error) {
                                    try {
                                        delete change.doc
                                        ;(
                                            change as
                                                unknown as
                                                {error: unknown}
                                        ).error = error
                                    } catch (error) {
                                        console.error(error)
                                    }
                                }
                        }
                    )
                else if ((result as Partial<Promise<ChangesResponse>>).then)
                    void (result as Promise<ChangesResponse>).then(
                        (results) => {
                            for (const change of results.results)
                                if (change.doc)
                                    try {
                                        authorizeChange(change.doc)
                                    } catch (error) {
                                        try {
                                            delete change.doc
                                            ;(
                                                change as
                                                    unknown as
                                                    {error: unknown}
                                            ).error = error
                                        } catch (error) {
                                            void log.error(error)
                                        }
                                    }
                        }
                    )
            return result
        }) as Connection['changes']
        /*
            NOTE: The changes route may request changes asynchronously (e.g.
            a longpoll feed waiting for the next change), so the authorizing
            wrapper has to stay for the whole request. Since database
            instances are shared between requests, it is provided via a
            request specific object delegating everything else to the
            database.
        */
        request.db = Object.create(
            database,
            {changes: {configurable: true, value: changes, writable: true}}
        ) as Connection
        next()
    }) as SecondParameter<typeof expressPouchDBInstance.get>
    expressPouchDBInstance.get('/:db/_changes', authorizedChanges)
    expressPouchDBInstance.post('/:db/_changes', jsonParser, authorizedChanges)

    for (const [_name, module] of routesToPostpone[0])
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        module(expressPouchDBInstance)
    // routes/find
    expressPouchDBInstance.post(
        '/:db/_find',
        jsonParser,
        async (
            givenRequest: IncomingHTTPMessage, response: HTTP1ServerResponse
        ) => {
            const request = givenRequest as (
                IncomingHTTPMessage &
                {
                    body: FindRequest<PlainObject>
                    couchSession: {userCtx: Partial<UserContext>}
                    couchSecurityObj: Partial<SecuritySettings>
                    db: Connection
                }
                )
            /*
                NOTE: We always have to determine type to be able to evaluate
                type based authorization rules.
            */
            let addedType = false
            if (
                Array.isArray(request.body.fields) &&
                !request.body.fields.includes(specialNames.type)
            ) {
                request.body.fields.push(specialNames.type)
                addedType = true
            }
            try {
                const hookData = {request, response}
                let result = await pluginAPI.callStack<
                    State<{
                        request: typeof request
                        response: HTTP1ServerResponse
                    }>,
                    FindResponse<object> | undefined
                >({
                    ...state,
                    hook: 'onPouchDBFind',
                    data: hookData
                }) as FindResponse<object> | undefined

                if (!result?.docs)
                    result = await request.db.find(request.body)
                // authorize documents
                const modelRolesMapping =
                    determineModelRolesMapping(configuration.model)

                for (const document of result.docs)
                    try {
                        authorize(
                            document,
                            null,
                            request.couchSession.userCtx,
                            request.couchSecurityObj,
                            modelRolesMapping,
                            true,
                            specialNames
                        )
                        if (addedType)
                            delete (document as Mapping)[specialNames.type]
                    } catch (error) {
                        sendError(response, error, 403)
                        return
                    }
                // endregion
                sendJSON(response, 200, result)
            } catch (error) {
                sendError(response, error, 400)
            }
        }
    )

    for (const [_name, module] of routesToPostpone[1])
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        module(expressPouchDBInstance)

    // routes/attachments
    expressPouchDBInstance.get(
        '/:db/:id/:attachment(*)',
        async (
            givenRequest: IncomingHTTPMessage,
            response: HTTP1ServerResponse,
            next
        ) => {
            const request = givenRequest as (
                IncomingHTTPMessage &
                {
                    couchSession: {userCtx: Partial<UserContext>}
                    couchSecurityObj: Partial<SecuritySettings>
                    db: Connection
                    params: Mapping
                    query: Mapping
                }
            )

            try {
                const modelRolesMapping =
                    determineModelRolesMapping(configuration.model)

                const {docs: [document]} = await request.db.find({
                    fields: [specialNames.type],
                    selector: {[specialNames.id]: request.params.id}
                })
                // NOTE: Not existing documents are reported by the database.
                if (!(document as Partial<Document> | undefined)) {
                    next()
                    return
                }

                try {
                    /*
                        NOTE: Only the requested file has to be authorized so
                        the type (needed to determine corresponding roles) is
                        provided via the old document since only the new one's
                        properties are checked.
                    */
                    authorize(
                        {
                            [specialNames.attachment]: {
                                [request.params.attachment]: {}
                            }
                        },
                        {
                            [specialNames.type]: document[specialNames.type]
                        } as unknown as Partial<Document>,
                        request.couchSession.userCtx,
                        request.couchSecurityObj,
                        modelRolesMapping,
                        true,
                        specialNames
                    )
                } catch (error) {
                    sendError(response, error, 403)
                    return
                }
            } catch (error) {
                sendError(response, error, 400)
                return
            }
            next()
        }
    )
    // We already cover put and delete attachment via "bulkDocs" operation.

    for (const [_name, module] of routesToPostpone[2])
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        module(expressPouchDBInstance)

    // routes/documents
    expressPouchDBInstance.get(
        '/:db/:id(*)',
        async (
            givenRequest: IncomingHTTPMessage, response: HTTP1ServerResponse
        ) => {
            const request = givenRequest as (
                IncomingHTTPMessage &
                {
                    couchSession: { userCtx: Partial<UserContext> }
                    couchSecurityObj: Partial<SecuritySettings>
                    db: Connection
                    params: Mapping
                    query: Mapping
                }
            )

            try {
                const modelRolesMapping =
                    determineModelRolesMapping(configuration.model)

                const document: unknown =
                    await request.db.get(request.params.id, request.query)

                try {
                    /*
                        NOTE: Requesting specific revisions (via "open_revs")
                        results in a list of found ("ok") or missing
                        revisions.
                    */
                    for (const item of Array.isArray(document) ?
                        (document as Array<{ok?: Document}>)
                            .filter((item) => item.ok)
                            .map((item) => item.ok as Document) :
                        [document as Document]
                    )
                        authorize(
                            item,
                            null,
                            request.couchSession.userCtx,
                            request.couchSecurityObj,
                            modelRolesMapping,
                            true,
                            specialNames
                        )
                } catch (error) {
                    sendError(response, error, 403)
                    return
                }
                sendJSON(response, 200, document)
            } catch (error) {
                sendError(response, error, 400)
            }
        }
    )

    // We already cover delete and copy via "get" and "bulkDocs" operation.

    for (const [_name, module] of routesToPostpone[3])
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call
        module(expressPouchDBInstance)

    if (!isInMemory)
        /*
            NOTE: Currently needed to use synchronized folder creation to avoid
            having the folder not yet persisted in following execution when
            working on not mounted locations. Seems to be an issue within a
            container environment.

            await makeDirectorPath(resolve(configuration.path))
        */
        makeDirectorPathSync(resolve(configuration.path))

    await pluginAPI.callStack<State<InitializeExpressPouchDBStateData>>({
        ...state,
        hook: 'initializeExpressPouchDB',
        data: {expressInstance, expressPouchDBInstance}
    })

    expressInstance.use('/', expressPouchDBInstance)

    return {expressInstance, expressPouchDBInstance}
}
/**
 * Starts server process.
 * @param state - Application state.
 * @param expressUtilities - Optional express related utilities.
 * @returns A promise representing the server process wrapped in a promise
 * which resolves after server is reachable.
 */
export const start = async (
    state: State,
    expressUtilities?: (typeof import('./loadExpress'))['default']
): Promise<void> => {
    const {
        configuration, pluginAPI, services: {couchdb: {
            backendConnector, server
        }}
    } = state
    const {couchdb: {runner: runnerConfiguration}} = configuration
    const {runner} = server

    // region create configuration file if needed
    if (runner.configurationFile) {
        try {
            await mkdir(
                dirname(runner.configurationFile.path), {recursive: true}
            )
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST')
                throw error
        }

        await writeFile(
            runner.configurationFile.path,
            runner.configurationFile.content,
            {encoding: configuration.core.encoding}
        )
    }
    // endregion

    const name = ([] as Array<string>).concat(runner.names)[0]
    if ((runner as InPlaceRunner).packages) {
        /*
            We run into memory leaks and ongoing background tasks if we try to
            fully reinitialize express with pouchdb here.
        */
        if (!server.expressInstance) {
            const {expressInstance, expressPouchDBInstance} =
                await initializeExpress(
                    name,
                    state,
                    backendConnector,
                    configuration.couchdb,
                    runner.configuration as LocalDatabaseConfiguration,
                    pluginAPI,
                    expressUtilities
                )
            server.expressInstance = expressInstance
            server.expressPouchDBInstance = expressPouchDBInstance
        }

        await new Promise<void>((resolve, reject) => {
            let listening = false
            server.process = server.expressInstance?.listen(
                configuration.couchdb.runner.port,
                // NOTE: Express also calls back with listening errors.
                (error?: Error) => {
                    if (error)
                        reject(error)
                    else {
                        listening = true
                        resolve()
                    }
                }
            )
            server.process?.on('close', () => {
                server.resolve.call(this)
            })
            server.process?.on('error', (error: Error) => {
                // NOTE: Errors during listening (e.g. port in use) fail start.
                if (listening)
                    server.reject.call(this, error)
                else
                    reject(error)
            })
        })
    } else {
        void log.info(`Couchdb runner is: "${name}".`)

        const binaryRunner = runner as BinaryRunner

        server.process = spawnChildProcess(
            (
                runnerConfiguration.memoryInMegaByte === 'default' ?
                    binaryRunner.binaryFilePath as string :
                    runnerConfiguration.nodePath
            ),
            (
                runnerConfiguration.memoryInMegaByte === 'default' ?
                    [] :
                    [
                        '--max-old-space-size=' +
                        runnerConfiguration.memoryInMegaByte,
                        binaryRunner.binaryFilePath as string
                    ]
            )
                .concat(binaryRunner.arguments ? binaryRunner.arguments : []),
            {
                cwd: (eval('process') as typeof process).cwd(),
                env: (
                    Object.prototype.hasOwnProperty.call(
                        runner, 'environment'
                    ) ?
                        {
                            ...(eval('process') as typeof process).env,
                            ...binaryRunner.environment
                        } :
                        (eval('process') as typeof process).env
                ),
                shell: true,
                stdio: 'inherit'
            }
        )

        // Forward process events to service promise.
        ;(new Promise((
            resolve: ProcessCloseCallback, reject: ProcessErrorCallback
        ): void => {
            for (const closeEventName of CLOSE_EVENT_NAMES)
                server.process?.on(
                    closeEventName,
                    getProcessCloseHandler(
                        resolve,
                        reject,
                        {process: server.process, reason: closeEventName}
                    )
                )
        }))
            .then(
                /*
                    NOTE: Please be aware of newly set server instances when
                    resolving happens here.
                 */
                (value: ProcessCloseReason) => {
                    server.resolve.call(this, value)
                },
                (reason: unknown) => {
                    server.reject.call(this, reason as ProcessCloseReason)
                }
            )
    }

    await checkReachability(
        getEffectiveURL(configuration.couchdb, false, false), {wait: true}
    )
}
/**
 * Stops open database connection if exists, stops server process, restarts
 * server process and re-initializes server connection.
 * @param state - Application state.
 * @param destroy - Defined whether the database should be destroyed or just
 * closed.
 * @param expressUtilities - Optional express related utilities.
 * @returns Given object of services wrapped in a promise resolving after
 * finish.
 */
export const restart = async (
    state: State,
    destroy = false,
    expressUtilities?: (typeof import('./loadExpress'))['default']
): Promise<void> => {
    const {configuration, pluginAPI, services} = state
    const {couchdb: {server}} = services

    const resolveServerProcessBackup = server.resolve
    const rejectServerProcessBackup = server.reject

    // Avoid to notify web node about server process stop.
    const temporaryServerPromise = new Promise((resolve, reject) => {
        server.resolve = resolve
        server.reject = reject
    })
    await stop(services, configuration, destroy)

    // NOTE: Pouchdb needs some time finished further microtasks.
    await temporaryServerPromise

    // Reattach server process to web nodes process pool.
    server.resolve = resolveServerProcessBackup
    server.reject = rejectServerProcessBackup

    await initializeConnection(services, configuration, false)

    await start(state, expressUtilities)

    await pluginAPI.callStack<State>({...state, hook: 'restartCouchdb'})
}
/**
 * Stops open database connection if exists and stops server process.
 * @param services - An object with stored service instances.
 * @param services.couchdb - Couchdb service instance.
 * @param configuration - Mutable by plugins extended configuration object.
 * @param configuration.couchdb - Mutable by plugins extended configuration
 * object.
 * @param destroy - Defined whether the database should be destroyed or just
 * closed.
 * @returns Given object of services wrapped in a promise resolving after
 * finish.
 */
export const stop = async (
    {couchdb}: Services,
    {couchdb: configuration}: Configuration,
    destroy = false
): Promise<void> => {
    if (destroy)
        await couchdb.connection.destroy()
    else {
        const promise = couchdb.connection.close() as Promise<void> | undefined
        if (promise?.catch) {
            /*
                NOTE: Waiting for close promise to resolved often takes endless
                time.
            */
            promise.catch((error: unknown) => {
                void log.error(
                    'Couchdb connection could not be gracefully closed:',
                    error
                )
            })
            await waitWithTimeout(
                promise,
                configuration.closeTimeoutInSeconds,
                'couchdb connection to close'
            )
        }
    }

    if (couchdb.server.process)
        if ((couchdb.server.runner as InPlaceRunner).packages)
            (couchdb.server.process as HTTPServer).close()
        else
            (couchdb.server.process as ChildProcess).kill('SIGINT')

    await checkUnreachability(getEffectiveURL(configuration), {wait: true})
}
