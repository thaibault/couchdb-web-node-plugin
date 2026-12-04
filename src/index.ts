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
import type {ProcessCloseReason} from 'clientnode'
import type {PluginPromises} from 'web-node/type'

import type {
    ChangesStream,
    Models,
    PluginHandler,
    PropertyDefinition,
    Services,
    ServicesState,
    State
} from './type'

import {copy, globalContext, isFile, Semaphore, timeout} from 'clientnode'
import {readFile, unlink} from 'fs/promises'
import {resolve} from 'path'
import {fileURLToPath} from 'url'

import {getEffectiveURL, initializeConnection, log} from './helper'
import {restart, start, stop} from './server'
import {
    attachChangesHook,
    cancelChangesStreams,
    createChangesErrorHandler,
    createChangesStream
} from './indexParts/changesStream'
import {
    applyDatabaseConfiguration, ensureSecuritySettings
} from './indexParts/databaseConfiguration'
import {
    addDanglingForeignKeysRemoval,
    attachDanglingForeignKeysRemover,
    attachForeignKeysUpdater,
    createForeignKeysChangesStreams
} from './indexParts/foreignKeys'
import {compactDatabase, updateGenericIndexes} from './indexParts/indexes'
import {
    addMaterializedViewsReinitialization,
    attachMaterializedViewsUpdater,
    createMaterializedViewsChangesStream
} from './indexParts/materializedViews'
import {runAutoMigration} from './indexParts/migration'
import {createConnectors, determineRunner} from './indexParts/runner'
import {ensureAdminUser, ensureUsers} from './indexParts/users'
import {
    addDocumentValidation,
    checkConstraintDescriptions,
    updateValidationDesignDocuments
} from './indexParts/validation'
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

    createConnectors({configuration, couchdb})

    addDocumentValidation({configuration, couchdb})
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

    addMaterializedViewsReinitialization({
        configuration,
        couchdb,
        specialNames
    })
    addDanglingForeignKeysRemoval({
        configuration,
        couchdb,
        idName,
        typeName
    })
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
    // NOTE: Both services have been provided above.
    await couchdb.reinitializeMaterializedViews?.()
    if (Object.keys(couchdb.foreignKeys.static).length > 0)
        await couchdb.removeDanglingForeignKeys?.()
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
    const context = {
        changesRunnerSemaphore,
        configuration,
        couchdb,
        pluginAPI,
        resetNumberOfErrors: () => {
            resetNumberOfErrors()
        },
        specialNames,
        state
    }
    /**
     * (Re-)Initializes the generic, materialized views and foreign key changes
     * streams, registers their error and change handlers and triggers the
     * "couchdbInitializeChangesStream" hook.
     * @returns Promise resolving when all changes streams have been
     * initialized.
     */
    const initialize = async (): Promise<void> => {
        // NOTE: Avoid running outdated streams in parallel to new ones.
        cancelChangesStreams(couchdb)

        createChangesStream(context)
        createMaterializedViewsChangesStream(context)
        createForeignKeysChangesStreams(context)

        void couchdb.changesStream.on('error', handleError)
        if (couchdb.updateForeignKeysChangesStream)
            void couchdb.updateForeignKeysChangesStream.on(
                'error', handleError
            )
        if (couchdb.removeDanglingForeignKeysChangesStream)
            void couchdb.removeDanglingForeignKeysChangesStream.on(
                'error', handleError
            )
        if (couchdb.updateMaterializedViewsChangesStream)
            void couchdb.updateMaterializedViewsChangesStream.on(
                'error', handleError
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

        attachForeignKeysUpdater(context)
        attachDanglingForeignKeysRemover(context)
        attachMaterializedViewsUpdater(context)
        attachChangesHook(context)

        void log.info('Changes stream initialized.')
    }
    const {handleError, resetNumberOfErrors} =
        createChangesErrorHandler(context, initialize)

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
