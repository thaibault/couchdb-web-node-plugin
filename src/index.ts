// #!/usr/bin/env babel-node
// -*- coding: utf-8 -*-
/** @module couchdb-web-node-plugin */
'use strict'
/* !
    region header
    [Project page](https://tsickert.com/couchdb-web-node-plugin)

    Copyright Torben Sickert (info["~at~"]tsickert.com) 16.12.2012

    License
    -------

    This library written by Torben Sickert stands under a creative commons
    naming 4.0 international license.
    See https://creativecommons.org/licenses/by/4.0/deed.de
    endregion
*/
// region imports
import type {Mapping, ProcessCloseReason} from 'clientnode'
import type {PluginPromises} from 'web-node/type'

import type {
    ChangesResponseChange,
    ChangesStream,
    DatabaseError,
    FullDocument,
    InPlaceRunner,
    LocalDatabaseConfiguration,
    MaterializedViewDocument,
    Model,
    Models,
    PluginHandler,
    PropertyDefinition,
    BinaryRunner,
    Services,
    ServicesState,
    State,
    StaticForeignKeys
} from './type'

import {
    copy,
    evaluate,
    evaluateSelector,
    evaluateSelectorUntilLastObject,
    globalContext,
    isFile,
    isObject,
    Lock,
    represent,
    Semaphore,
    timeout
} from 'clientnode'
import {readFile, unlink} from 'fs/promises'
import {resolve} from 'path'
import {fileURLToPath} from 'url'
import PouchDBMemoryPlugin from 'pouchdb-adapter-memory'
import PouchDBFindPlugin from 'pouchdb-find'
import PouchDB from 'pouchdb-node'
import PouchDBValidationPlugin from 'pouchdb-validation'

import {validateDocumentUpdate} from './databaseHelper'
import {
    applyModelsInheritance,
    getConnectorOptions,
    getEffectiveURL,
    getPouchDBPlugin,
    initializeConnection,
    log
} from './helper'
import {restart, start, stop} from './server'
import {determineRunner} from './indexParts/runner'
import {ensureAdminUser, ensureUsers} from './indexParts/users'
import {
    applyDatabaseConfiguration, ensureSecuritySettings
} from './indexParts/databaseConfiguration'
import {
    checkConstraintDescriptions, updateValidationDesignDocuments
} from './indexParts/validation'
import {runAutoMigration} from './indexParts/migration'
import {compactDatabase, updateGenericIndexes} from './indexParts/indexes'
// endregion
/**
 * Launches an application server und triggers all some pluginable hooks on
 * an event.
 */
/**
 * Appends an application server to the web node services.
 * @param state - Application state.
 * @param state.configuration - Applications configuration.
 * @param state.configuration.couchdb - Plugins configuration.
 * @param state.services - Applications services.
 * @returns Promise resolving to nothing.
 */
export const preLoadService = async ({
    configuration: {couchdb: configuration}, services
}: ServicesState): Promise<void> => {
    if (!Object.prototype.hasOwnProperty.call(services, 'couchdb'))
        services.couchdb = {} as Services['couchdb']
    const {couchdb} = services

    if (!Object.prototype.hasOwnProperty.call(couchdb, 'server')) {
        couchdb.server = {} as Services['couchdb']['server']

        await determineRunner({configuration, couchdb})
    }

    if (!Object.prototype.hasOwnProperty.call(couchdb, 'connector')) {
        const backendConnectorConfiguration: LocalDatabaseConfiguration = (
            (couchdb.server.runner.configuration as
                Partial<BinaryRunner['configuration']>
            ).values &&
            (couchdb.server.runner.configuration as
                BinaryRunner['configuration']
            ).values['couchdb/database_dir']
        ) ?
            /*
                NOTE: If we have a database server running outside of this
                process (called via a configured binary), we need to configure
                the path prefix only. Further configuration will be made via
                http requests.
            */
            {
                prefix:
                    resolve(String(
                        /*
                            eslint-disable
                            @typescript-eslint/no-unnecessary-type-assertion
                        */
                        (couchdb.server.runner.configuration as
                            BinaryRunner['configuration']
                        ).values['couchdb/database_dir'] as
                            number | string
                        /*
                            eslint-enable
                            @typescript-eslint/no-unnecessary-type-assertion
                        */
                    )) +
                    '/'
            } :
            couchdb.server.runner.configuration as
                InPlaceRunner['configuration']
        couchdb.backendConnector = PouchDB
            .plugin(PouchDBMemoryPlugin)
            .plugin(PouchDBFindPlugin)
            .plugin(PouchDBValidationPlugin)
            .plugin(getPouchDBPlugin(configuration))
            .defaults(backendConnectorConfiguration) as typeof PouchDB
        // Plugins are already applied via backend connector via prototype.
        couchdb.connector = PouchDB
            .defaults(getConnectorOptions(configuration.connector)) as
                typeof PouchDB

        if (configuration.debug)
            couchdb.connector.debug.enable('*')
    }

    const modelConfiguration = copy(configuration.model)
    delete (modelConfiguration.property as
        {defaultDefinition?: PropertyDefinition}
    ).defaultDefinition
    delete (modelConfiguration as {entities?: Models}).entities
    const models = applyModelsInheritance(configuration.model)

    // Export validate document function to be used by other plugins.
    couchdb.validateDocument = (
        document: FullDocument,
        options: {
            checkPublicModelType?: boolean
            type?: string
            oldDocument?: FullDocument
        }
    ): Error | true => {
        const oldDocument = copy(options.oldDocument ?? document)
        const checkPublicModelType = Boolean(options.checkPublicModelType)
        document = copy(document)

        document[configuration.model.property.name.special.updateStrategy] =
            'migrate'

        if (options.type)
            document[modelConfiguration.property.name.special.type] =
                oldDocument[modelConfiguration.property.name.special.type] =
                options.type

        try {
            validateDocumentUpdate(
                /*
                    NOTE: Removed property marked with "null" will be removed
                    so final removing would be skipped if we do not use a copy
                    here.
                */
                document,
                /*
                    NOTE: During processing attachments sub object will be
                    manipulated so copying is needed to copy to avoid
                    unexpected behavior in this context.
                */
                oldDocument,
                {
                    db: configuration.databaseName,
                    name: configuration.admin.name,
                    roles: ['_admin']
                },
                // NOTE: We need a copy to ignore validated document caches.s
                copy(configuration.security[configuration.databaseName]),
                modelConfiguration,
                models,
                checkPublicModelType
            )
            return true
        } catch (error) {
            if (
                Object.prototype.hasOwnProperty.call(error, 'forbidden') &&
                (error as {forbidden: string}).forbidden.startsWith(
                    'NoChange:'
                )
            )
                return true

            return error as Error
        }
    }
}
/**
 * Start database's child process and return a Promise which observes this
 * service.
 * @param state - Application state.
 * @param state.configuration - Applications configuration.
 * @param state.services - Applications services.
 * @returns A mapping to promises which correspond to the plugin specific
 * continues services.
 */
export const loadService = async (state: State): Promise<PluginPromises> => {
    if (!globalContext.fetch)
        throw new Error('Missing fetch implementation.')

    const {configuration, services} = state

    const specialNames = configuration.couchdb.model.property.name.special
    const {id: idName, revision: revisionName, type: typeName} = specialNames

    let promise: null | Promise<ProcessCloseReason | undefined> = null
    const {couchdb} = services

    // region add create/reinitialize materialized views functionality
    couchdb.reinitializeMaterializedViews = async () => {
        for (const [id, viewConfiguration] of Object.entries(
            configuration.couchdb.materializedViews
        )) {
            const viewDocument: Partial<MaterializedViewDocument> = {
                [specialNames.type]: id,
                [specialNames.id]: id
            }
            for (const [name, viewDataConfiguration] of Object.entries(
                viewConfiguration
            )) {
                const rawData =
                    await couchdb.connection.find(viewDataConfiguration.query)

                if (viewDataConfiguration.initialMapperExpression) {
                    const result = evaluate(
                        viewDataConfiguration.initialMapperExpression,
                        {scope: {data: rawData.docs}}
                    )

                    if (result.error)
                        void log.warn(
                            'Could not execute initial expression "' +
                            viewDataConfiguration.initialMapperExpression +
                            `" for property "${name}" in view document`,
                            `"${id}":`,
                            result.error
                        )
                    else
                        viewDocument[name] = result.result
                } else
                    viewDocument[name] = rawData.docs
            }

            void log.info(`Initialize view ${id}:`, represent(viewDocument))
            await couchdb.connection.put(viewDocument)
        }
    }
    // endregion
    // region add remove dangling foreign keys functionality
    couchdb.foreignKeys = {
        static: {},
        runtime: {}
    }
    /**
     * Determines recursively all foreign key properties of given model with
     * their target model names and property paths.
     * @param model - Model to analyze.
     * @param path - Property path leading to given (nested) model.
     * @returns List of foreign key selectors.
     */
    const determineForeignKeySelectors = (
        model: Model, path: Array<string> = []
    ): StaticForeignKeys => {
        let result: StaticForeignKeys = []
        for (const [name, property] of Object.entries(model))
            if (typeof property.type === 'string') {
                if (Object.prototype.hasOwnProperty.call(
                    configuration.couchdb.model.entities, property.type
                ))
                    result = result.concat(determineForeignKeySelectors(
                        configuration.couchdb.model.entities[property.type],
                        path.concat(name)
                    ))
                else if ((property.type as string).startsWith('foreignKey:')) {
                    let foreignModelName = (property.type as string)
                        .substring('foreignKey:'.length)
                    if (foreignModelName.endsWith('[]'))
                        foreignModelName = foreignModelName.substring(
                            0, foreignModelName.length - 2
                        )

                    result.push({
                        targetModelName: foreignModelName,
                        propertySelector: path.concat(name)
                    })
                }
            } else if (isObject(property.type))
                result = result.concat(determineForeignKeySelectors(
                    property.type as Model, path.concat(name)
                ))

        return result
    }
    for (const [modelName, model] of Object.entries(
        configuration.couchdb.model.entities
    )) {
        const foreignKeySelectors = determineForeignKeySelectors(model)
        if (foreignKeySelectors.length > 0)
            couchdb.foreignKeys.static[modelName] = foreignKeySelectors
    }
    couchdb.removeDanglingForeignKeys = async () => {
        couchdb.foreignKeys.runtime = {}

        /**
         * Registers a runtime reference from given document to given target
         * document.
         * @param id - Id of the document holding the reference.
         * @param selector - Dot separated property path of the reference.
         * @param targetID - Id of the referenced document.
         */
        const addReference = (
            id: string, selector: string, targetID: string
        ) => {
            if (Array.isArray(couchdb.foreignKeys.runtime[id]))
                couchdb.foreignKeys.runtime[id].push({
                    propertySelector: selector.split('.'),
                    id: targetID
                })
            else
                couchdb.foreignKeys.runtime[id] = [{
                    propertySelector: selector.split('.'),
                    id: targetID
                }]
        }

        for (const [modelName, staticForeignKeys] of Object.entries(
            couchdb.foreignKeys.static
        )) {
            const selectors = staticForeignKeys.map(
                ({propertySelector}) => propertySelector.join('.')
            )
            const query = {
                selector: {$and: [
                    {[typeName]: modelName},
                    {$or: selectors.map((selector) =>
                        ({[selector]: {$exists: true}})
                    )}
                ]},
                fields: ([idName] as Array<string>).concat(selectors)
            }
            for (const document of (
                await couchdb.connection.find(query)
            ).docs as Array<Mapping<Array<string> | string>>)
                for (const selector of selectors) {
                    const [object, lastKey] =
                        evaluateSelectorUntilLastObject<Mapping<unknown>>(
                            selector, document
                        )
                    const key = lastKey as unknown as string
                    const value = object[key] as string

                    if (!value)
                        continue

                    if (Array.isArray(value))
                        for (const id of value as Array<string>)
                            if ((await couchdb.connection.find(
                                {selector: {[idName as string]: id}}
                            )).docs.length === 0) {
                                void log.info(
                                    'Found dangling document reference',
                                    `(${id}) in document`,
                                    `${represent(document)} of type`,
                                    `"${modelName}" in array of property`,
                                    `"${selector}". Removing the reference.`
                                )

                                object[key] = value
                                    .filter((givenID) => givenID !== id)
                                await couchdb.connection.put(document)
                            } else
                                addReference(
                                    id, selector, document[idName] as string
                                )
                    else if ((await couchdb.connection.find(
                        {selector: {[idName as string]: value}}
                    )).docs.length === 0) {
                        void log.info(
                            'Found dangling document reference',
                            `(${value}) in document`,
                            `${represent(document)} of type`,
                            `"${modelName}" in property "${selector}".`,
                            'Removing the reference.'
                        )

                        object[key] = null
                        await couchdb.connection.put(document)
                    } else
                        addReference(
                            value, selector, document[idName] as string
                        )
                }
        }
    }
    // endregion
    if (Object.prototype.hasOwnProperty.call(couchdb.server, 'runner')) {
        await start(
            state,
            (state as unknown as State<
                {
                    couchdbWebNodeExpressUtilities?: (
                        typeof import('./loadExpress')
                    )['default']
                } |
                undefined
            >).data?.couchdbWebNodeExpressUtilities
        )

        couchdb.server.restart = restart
        couchdb.server.start = start
        couchdb.server.stop = stop

        promise = new Promise<ProcessCloseReason | undefined>((
            resolve: (value?: ProcessCloseReason) => void,
            reject: (reason: Error | ProcessCloseReason) => void
        ): void => {
            // NOTE: These callbacks can be reassigned during server restart.
            couchdb.server.resolve = resolve
            couchdb.server.reject = reject
        })
    }

    if (Object.prototype.hasOwnProperty.call(couchdb, 'connection'))
        return {couchdb: promise}

    const urlPrefix = getEffectiveURL(configuration.couchdb, false)
    const authorizationHeader = {
        Authorization:
            'Basic ' +
            Buffer.from(
                `${configuration.couchdb.admin.name}:` +
                configuration.couchdb.admin.password,
                'binary'
            ).toString('base64')
    }
    const headers = {
        Accept: 'application/json',
        'Content-Type': 'application/json'
    }

    await ensureAdminUser({configuration, couchdb, urlPrefix})
    await ensureUsers({configuration, couchdb, urlPrefix})

    await applyDatabaseConfiguration(
        {authorizationHeader, configuration, couchdb, urlPrefix}
    )

    await initializeConnection(services, configuration)

    await ensureSecuritySettings({configuration, headers, urlPrefix})

    const modelConfiguration = copy(configuration.couchdb.model)

    delete (modelConfiguration.property as
        {defaultDefinition?: PropertyDefinition}
    ).defaultDefinition
    delete (modelConfiguration as {entities?: Models}).entities

    const models = configuration.couchdb.model.entities

    if (configuration.couchdb.model.updateValidation) {
        /*
            NOTE: We import pre-transpiled JavaScript code here. The path is
            derived from "import.meta.url" via "path" utilities instead of
            using "import.meta.resolve": webpack statically resolves any
            "import.meta.resolve" call whose argument evaluates to a string
            (even after a minifier inlined a former variable) into a module
            dependency. That would emit the referenced source file (overwriting
            our own source file since build output and sources share the same
            directory) or, when consumed by a bundling application, reference
            a module which is not part of its bundle. Resolution is therefore
            deferred to runtime.
        */
        const databaseHelperCode: string = await readFile(
            resolve(fileURLToPath(import.meta.url), '..', 'databaseHelper.cjs'),
            {encoding: configuration.core.encoding, flag: 'r'}
        )
        await updateValidationDesignDocuments({
            configuration,
            couchdb,
            databaseHelperCode,
            idName,
            modelConfiguration,
            models,
            revisionName,
            specialNames
        })
        checkConstraintDescriptions({models, specialNames})
    }

    await runAutoMigration({
        configuration,
        couchdb,
        idName,
        modelConfiguration,
        models,
        revisionName,
        services,
        typeName
    })
    await updateGenericIndexes({configuration, couchdb, models, typeName})
    await couchdb.reinitializeMaterializedViews()
    if (Object.keys(couchdb.foreignKeys.static).length > 0)
        await couchdb.removeDanglingForeignKeys()
    await compactDatabase({configuration, couchdb})

    return {couchdb: promise}
}
/**
 * Add database event listener to auto restart database server on unexpected
 * server issues.
 * @param state - Application state.
 * @returns Promise resolving to nothing.
 */
export const postLoadService = async (state: State): Promise<void> => {
    const {configuration: {couchdb: configuration}, pluginAPI, services} =
        state
    const {couchdb} = services
    const specialNames = configuration.model.property.name.special
    // region register database changes stream
    /*
        Maximum time one request could take + number of retries plus there
        waiting times.
    */
    let numberOfErrorsThrough = 0
    /*
        NOTE: Use this code to test changes stream reinitialization and
        database server restarts. Play with length of interval to trigger error
        events.
    */
    /*
    setInterval(
        () => {
            couchdb.changesStream.emit('error', {test: 2})
        },
        6 * 1000
    )
    */
    const changesRunnerSemaphore = new Semaphore(
        configuration.numberOfParallelChangesRunner
    )
    /**
     * (Re-)Initializes the generic, materialized views and foreign key changes
     * streams, registers their error and change handlers and triggers the
     * "couchdbInitializeChangesStream" hook.
     * @returns Promise resolving when all changes streams have been
     * initialized.
     */
    const initialize = async (): Promise<void> => {
        // region generic changes stream
        if (couchdb.changesStream as unknown as boolean)
            couchdb.changesStream.cancel()

        const changesConfiguration = configuration.changesStream
        if (couchdb.lastChangesSequenceIdentifier !== undefined)
            changesConfiguration.since = couchdb.lastChangesSequenceIdentifier

        void log.info(
            'Initialize changes stream since',
            `"${String(changesConfiguration.since)}".`
        )

        couchdb.changesStream =
            couchdb.connection.changes(changesConfiguration)
        // endregion
        // region materialized views changes stream
        if (Object.keys(configuration.materializedViews).length) {
            const updateMaterializedViewsChangesConfiguration =
                configuration.updateMaterializedViewsChangesStream
            if (
                couchdb
                    .lastUpdateMaterializedViewsChangesSequenceIdentifier !==
                undefined
            )
                updateMaterializedViewsChangesConfiguration.since =
                    couchdb
                        .lastUpdateMaterializedViewsChangesSequenceIdentifier

            const updateMaterializedViewsChangesConfigurationSelector =
                {$and: [] as Array<PouchDB.Find.Selector>}
            for (const [id, viewConfiguration] of Object.entries(
                configuration.materializedViews
            )) {
                const orOperands: Array<PouchDB.Find.Selector> = []
                updateMaterializedViewsChangesConfigurationSelector.$and.push(
                    {[specialNames.id]: {$ne: id}},
                    {$or: orOperands}
                )
                for (const viewDataConfiguration of Object.values(
                    viewConfiguration
                ))
                    orOperands.push(viewDataConfiguration.query.selector)
            }
            updateMaterializedViewsChangesConfiguration.selector =
                updateMaterializedViewsChangesConfigurationSelector

            void log.info(
                'Initialize changes stream for views since "' +
                String(updateMaterializedViewsChangesConfiguration.since) +
                '".'
            )

            couchdb.updateMaterializedViewsChangesStream =
                couchdb.connection.changes(
                    updateMaterializedViewsChangesConfiguration
                )
        }
        // endregion
        // region foreign key changes stream
        if (Object.keys(couchdb.foreignKeys.static).length > 0) {
            const updateForeignKeysChangesConfiguration =
                configuration.updateForeignKeysChangesStream
            if (
                couchdb.lastUpdateForeignKeysChangesSequenceIdentifier !==
                    undefined
            )
                updateForeignKeysChangesConfiguration.since =
                    couchdb.lastUpdateForeignKeysChangesSequenceIdentifier
            updateForeignKeysChangesConfiguration.selector = {
                $or: Object
                    .keys(couchdb.foreignKeys.static)
                    .map((name) => (
                        {[specialNames.type]: name}
                    ))
            }
            void log.info(
                'Initialize changes stream to update foreign keys since',
                `"${String(updateForeignKeysChangesConfiguration.since)}"`,
                'with selector "' +
                represent(updateForeignKeysChangesConfiguration.selector) +
                '".'
            )
            couchdb.updateForeignKeysChangesStream =
                couchdb.connection.changes(
                    updateForeignKeysChangesConfiguration
                )

            const removeDanglingForeignKeysChangesConfiguration =
                configuration.removeDanglingForeignKeysChangesStream
            if (
                couchdb
                    .lastRemoveDanglingForeignKeysChangesSequenceIdentifier !==
                    undefined
            )
                removeDanglingForeignKeysChangesConfiguration.since =
                    couchdb
                        .lastRemoveDanglingForeignKeysChangesSequenceIdentifier
            removeDanglingForeignKeysChangesConfiguration.selector = {
                $or: Array.from(new Set(Object
                    .values(couchdb.foreignKeys.static)
                    .flatMap((staticForeignKeys) =>
                        staticForeignKeys.map(({targetModelName}) =>
                            targetModelName
                        )
                    )
                )).map((targetModelName) =>
                    ({[specialNames.type]: targetModelName})
                )
            }
            void log.info(
                'Initialize changes stream to remove dangling foreign keys',
                'since "' +
                String(removeDanglingForeignKeysChangesConfiguration.since) +
                '" with selector "' +
                represent(
                    removeDanglingForeignKeysChangesConfiguration.selector
                ) +
                '".'
            )
            couchdb.removeDanglingForeignKeysChangesStream =
                couchdb.connection.changes(
                    removeDanglingForeignKeysChangesConfiguration
                )
        }
        // endregion
        /**
         * Handles changes stream errors by reinitializing the changes streams
         * after an increasing waiting time and restarting the database server
         * when the configured number of retries has been exceeded.
         * @param error - Changes stream error.
         * @returns Promise resolving when the changes streams reinitialization
         * has been triggered.
         */
        const changesErrorHandler = async (
            error: DatabaseError
        ): Promise<void> => {
            numberOfErrorsThrough += 1
            if (
                numberOfErrorsThrough >
                configuration.changesStreamReinitializer.retries
            ) {
                void log.warn(
                    'Observing changes feed throws an error for',
                    `${String(numberOfErrorsThrough)} times through:`,
                    `${represent(error)} Restarting database server and`,
                    'reinitialize changes stream...'
                )

                numberOfErrorsThrough = 0
                couchdb.changesStream.cancel()
                couchdb.removeDanglingForeignKeysChangesStream?.cancel()
                couchdb.updateMaterializedViewsChangesStream?.cancel()

                await couchdb.server.restart(state)
            } else {
                const waitingTimeInSeconds =
                    Math.min(
                        configuration.changesStreamReinitializer
                            .retryWaitingFactorInSeconds **
                        numberOfErrorsThrough,
                        configuration.changesStreamReinitializer
                            .maximumRetryWaitingTimeInSeconds
                    )

                void log.warn(
                    'Observing changes feed throws an error for',
                    `${String(numberOfErrorsThrough)} of`,
                    String(
                        configuration.changesStreamReinitializer.retries
                    ),
                    `allowed times through: ${represent(error)}`,
                    'Reinitializing changes stream in',
                    `${String(waitingTimeInSeconds)} seconds...`
                )

                await timeout(1000 * waitingTimeInSeconds)
            }

            void initialize()
        }

        void couchdb.changesStream.on('error', changesErrorHandler)
        if (couchdb.updateForeignKeysChangesStream)
            void couchdb.updateForeignKeysChangesStream.on(
                'error', changesErrorHandler
            )
        if (couchdb.removeDanglingForeignKeysChangesStream)
            void couchdb.removeDanglingForeignKeysChangesStream.on(
                'error', changesErrorHandler
            )
        if (couchdb.updateMaterializedViewsChangesStream)
            void couchdb.updateMaterializedViewsChangesStream.on(
                'error', changesErrorHandler
            )

        await pluginAPI.callStack<State<{
            changesStream: ChangesStream
            updateMaterializedViewsChangesStream?: ChangesStream
        }>>({
            ...state,
            data: {
                changesStream: couchdb.changesStream,
                updateMaterializedViewsChangesStream:
                    couchdb.updateMaterializedViewsChangesStream
            },
            hook: 'couchdbInitializeChangesStream'
        })

        void couchdb.updateForeignKeysChangesStream?.on(
            'change',
            async (change: ChangesResponseChange) => {
                numberOfErrorsThrough = 0

                /*
                    We clear all references to this document since we build
                    them up again afterward.
                */
                for (const [documentID, runtimeForeignKeys] of Object.entries(
                    couchdb.foreignKeys.runtime
                ))
                    couchdb.foreignKeys.runtime[documentID] =
                        runtimeForeignKeys.filter(({id}) => id !== change.id)

                if (!change.deleted) {
                    let documents = (await couchdb.connection.find({
                        selector: {[specialNames.id]: change.id},
                        fields: [specialNames.type]
                    })).docs

                    if (documents.length === 0)
                        void log.warn(
                            `Could not find document with id "${change.id}"`,
                            'remembered as foreign key source.'
                        )
                    else {
                        const document = documents[0]

                        const selectors: Array<Array<string>> =
                            couchdb.foreignKeys.static[document[
                                specialNames.type
                            ] as string].map(({propertySelector}) =>
                                propertySelector
                            )

                        documents = (await couchdb.connection.find({
                            selector: {[specialNames.id]: change.id},
                            fields: selectors.map((selector) =>
                                selector.join('.')
                            )
                        })).docs

                        if (documents.length === 0)
                            void log.warn(
                                'Could not find document with id',
                                `"${change.id}" remembered as foreign`,
                                'key source.'
                            )
                        else {
                            const document = documents[0]

                            for (const selector of selectors) {
                                const documentIDs =
                                    ([] as Array<string>).concat(
                                        evaluateSelector(selector, document)
                                    )

                                for (const documentID of documentIDs)
                                    if (documentID) {
                                        if (!Object.prototype.hasOwnProperty
                                            .call(
                                                couchdb.foreignKeys.runtime,
                                                documentID
                                            )
                                        )
                                            couchdb.foreignKeys
                                                .runtime[documentID] = []

                                        couchdb.foreignKeys.runtime[documentID]
                                            .push({
                                                propertySelector: selector,
                                                id: change.id
                                            })
                                    }
                            }
                        }
                    }
                }

                couchdb.lastUpdateForeignKeysChangesSequenceIdentifier =
                    change.seq
            }
        )
        void couchdb.removeDanglingForeignKeysChangesStream?.on(
            'change',
            async (change: ChangesResponseChange) => {
                numberOfErrorsThrough = 0

                if (
                    change.deleted &&
                    Object.prototype.hasOwnProperty.call(
                        couchdb.foreignKeys.runtime, change.id
                    )
                ) {
                    for (const {propertySelector, id} of
                        couchdb.foreignKeys.runtime[change.id]
                    ) {
                        const selector = propertySelector.join('.')
                        const documents = (await couchdb.connection.find({
                            selector: {[specialNames.id]: id},
                            fields: [specialNames.id, selector]
                        })).docs

                        if (documents.length === 0) {
                            void log.warn(
                                `Could not find document with id "${id}"`,
                                'remembered as foreign key source.'
                            )
                            continue
                        }

                        const document = documents[0]

                        const [object, lastKey] =
                            evaluateSelectorUntilLastObject(selector, document)
                        const key = lastKey as unknown as string
                        const value = object[key]

                        void log.info(
                            'Found dangling document reference',
                            `(${change.id}) in document`,
                            `${represent(document)} in property`,
                            `"${selector}". Removing the reference.`
                        )

                        if (Array.isArray(value))
                            object[key] = value
                                .filter((id) => id !== change.id)
                        else
                            object[key] = null

                        document[specialNames.revision] = '0-latest'
                        try {
                            await couchdb.connection.put(document)
                        } catch (error) {
                            void log.warn(
                                'Could not remove dangling foreign key',
                                'relation:',
                                error
                            )
                        }
                    }

                    delete couchdb.foreignKeys.runtime[change.id]
                }

                couchdb
                    .lastRemoveDanglingForeignKeysChangesSequenceIdentifier =
                        change.seq
            }
        )

        const updateMaterializedViewsLock = new Lock()
        void couchdb.updateMaterializedViewsChangesStream?.on(
            'change',
            async (change: ChangesResponseChange) => {
                numberOfErrorsThrough = 0

                for (const [id, viewConfiguration] of Object.entries(
                    configuration.materializedViews
                )) {
                    const viewDocument: Partial<MaterializedViewDocument> = {
                        [specialNames.id]: id
                    }
                    try {
                        await updateMaterializedViewsLock.acquire(id)
                        let hasChanges = false

                        for (const [
                            name, viewDataConfiguration
                        ] of Object.entries(viewConfiguration))
                            if (viewDataConfiguration.updateExpression) {
                                const result = evaluate(
                                    viewDataConfiguration.updateExpression,
                                    {scope: {
                                        deleted: false,
                                        ...change,
                                        document: change.doc
                                    }}
                                )

                                if (result.error)
                                    void log.warn(
                                        'Could not execute update',
                                        'expression "' +
                                        viewDataConfiguration
                                            .updateExpression +
                                        `" for property "${name}" in view`,
                                        `document "${id}":`,
                                        result.error
                                    )
                                else if (result.result !== undefined) {
                                    hasChanges = true
                                    viewDocument[name] = result.result
                                }
                            }

                        if (hasChanges)
                            await couchdb.connection.put(viewDocument)
                    } catch (error) {
                        void log.warn('Updating view failed:', error)
                    } finally {
                        void updateMaterializedViewsLock.release(id)
                    }
                }

                couchdb.lastUpdateMaterializedViewsChangesSequenceIdentifier =
                    change.seq
            }
        )

        void couchdb.changesStream.on(
            'change',
            async (change: ChangesResponseChange) => {
                numberOfErrorsThrough = 0

                await changesRunnerSemaphore.acquire()

                try {
                    await pluginAPI.callStack<State<ChangesResponseChange>>({
                        ...state, data: change, hook: 'couchdbChange'
                    })
                    couchdb.lastChangesSequenceIdentifier = change.seq
                } catch (error) {
                    void log.error(
                        'An error occurred during on change database hook:',
                        error
                    )
                } finally {
                    changesRunnerSemaphore.release()
                }
            }
        )

        void log.info('Changes stream initialized.')
    }

    if (configuration.attachAutoRestarter) {
        void initialize()
        // Make sure that all listener have been assigned.
        await timeout()
    }
    // endregion
}
/**
 * Triggered when application will be closed soon.
 * @param state - Application state.
 * @param state.configuration - Applications configuration.
 * @param state.services - Applications services.
 * @returns Promise resolving to nothing.
 */
export const shouldExit = async (
    {configuration, services}: State
): Promise<void> => {
    await stop(services, configuration)

    delete (services as {couchdb?: Services['couchdb']}).couchdb

    const logFilePath = 'log.txt'
    if (await isFile(logFilePath))
        await unlink(logFilePath)
}

export const database = {
    preLoadService,
    loadService,
    postLoadService,
    shouldExit
} as PluginHandler
export default database
