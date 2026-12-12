// -*- coding: utf-8 -*-
/** @module indexParts/changesStream */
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
import type {
    ChangesResponseChange, ChangesStream, CouchDB, DatabaseError, State
} from '../type'

import {represent, timeout} from 'clientnode'

import {log} from '../helper'

import type {PostLoadServiceContext} from './context'
// endregion
/**
 * Cancels all running changes streams.
 * @param couchdb - Plugin service holding the changes streams.
 */
export const cancelChangesStreams = (
    couchdb: CouchDB
): void => {
    for (const changesStream of [
        couchdb.changesStream as ChangesStream | undefined,
        couchdb.updateMaterializedViewsChangesStream,
        couchdb.updateForeignKeysChangesStream,
        couchdb.removeDanglingForeignKeysChangesStream
    ])
        changesStream?.cancel()
}
/**
 * Creates the generic changes stream continuing at the last processed
 * sequence.
 * @param context - Values to act on.
 */
export const createChangesStream = (
    context: Pick<PostLoadServiceContext, 'configuration' | 'couchdb'>
): void => {
    const {configuration, couchdb} = context

    const changesConfiguration = configuration.changesStream
    if (couchdb.lastChangesSequenceIdentifier !== undefined)
        changesConfiguration.since = couchdb.lastChangesSequenceIdentifier

    void log.info(
        'Initialize changes stream since',
        `"${String(changesConfiguration.since)}".`
    )

    couchdb.changesStream =
        couchdb.connection.changes(changesConfiguration)
}
/**
 * Creates a handler for changes stream errors which reinitializes the changes
 * streams after an increasing waiting time and restarts the database server
 * when the configured number of retries has been exceeded.
 * @param context - Values to act on.
 * @param initialize - Function to (re-)initialize all changes streams.
 * @returns The error handler and a function to reset the error counter
 * (after successfully processed changes).
 */
export const createChangesErrorHandler = (
    context: Pick<
        PostLoadServiceContext, 'configuration' | 'couchdb' | 'state'
    >,
    initialize: () => Promise<void>
): {
    handleError: (error: DatabaseError) => Promise<void>
    resetNumberOfErrors: () => void
} => {
    const {configuration, couchdb, state} = context
    /*
        Maximum time one request could take + number of retries plus there
        waiting times.
    */
    const errorState = {numberOfErrorsThrough: 0}

    /**
     * Handles changes stream errors by reinitializing the changes streams
     * after an increasing waiting time and restarting the database server
     * when the configured number of retries has been exceeded.
     * @param error - Changes stream error.
     * @returns Promise resolving when the changes streams reinitialization
     * has been triggered.
     */
    const handleError = async (
        error: DatabaseError
    ): Promise<void> => {
        errorState.numberOfErrorsThrough += 1
        if (
            errorState.numberOfErrorsThrough >
            configuration.changesStreamReinitializer.retries
        ) {
            errorState.numberOfErrorsThrough = 0
            /*
                NOTE: A remote database server (without local runner) can not
                be restarted, so we only keep on re-initializing with the
                maximum waiting time.
            */
            if (typeof couchdb.server.restart === 'function') {
                void log.warn(
                    'Observing changes feed throws an error for',
                    String(configuration.changesStreamReinitializer.retries),
                    `times through: ${represent(error)} Restarting`,
                    'database server and reinitialize changes stream...'
                )

                // NOTE: All streams have to be re-created after a restart.
                cancelChangesStreams(couchdb)

                try {
                    await couchdb.server.restart(state)
                } catch (error) {
                    void log.error(
                        'Restarting database server failed:',
                        `${represent(error)}. Reinitializing changes stream`,
                        'anyway...'
                    )
                }
            } else {
                const waitingTimeInSeconds = configuration
                    .changesStreamReinitializer
                    .maximumRetryWaitingTimeInSeconds

                void log.warn(
                    'Observing changes feed throws an error for',
                    String(configuration.changesStreamReinitializer.retries),
                    `times through: ${represent(error)} No local database`,
                    'server to restart. Reinitializing changes stream in',
                    `${String(waitingTimeInSeconds)} seconds...`
                )

                cancelChangesStreams(couchdb)

                await timeout(1000 * waitingTimeInSeconds)
            }
        } else {
            const waitingTimeInSeconds =
                Math.min(
                    configuration.changesStreamReinitializer
                        .retryWaitingFactorInSeconds **
                    errorState.numberOfErrorsThrough,
                    configuration.changesStreamReinitializer
                        .maximumRetryWaitingTimeInSeconds
                )

            void log.warn(
                'Observing changes feed throws an error for',
                `${String(errorState.numberOfErrorsThrough)} of`,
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

    return {
        handleError,
        resetNumberOfErrors: () => {
            errorState.numberOfErrorsThrough = 0
        }
    }
}
/**
 * Triggers the "couchdbChange" hook for each change of the generic changes
 * stream with limited parallelism.
 * @param context - Values to act on.
 */
export const attachChangesHook = (
    context: Pick<
        PostLoadServiceContext,
        'changesRunnerSemaphore' |
        'couchdb' |
        'pluginAPI' |
        'resetNumberOfErrors' |
        'state'
    >
): void => {
    const {
        changesRunnerSemaphore,
        couchdb,
        pluginAPI,
        resetNumberOfErrors,
        state
    } = context

    void couchdb.changesStream.on(
        'change',
        async (change: ChangesResponseChange) => {
            resetNumberOfErrors()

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
}
