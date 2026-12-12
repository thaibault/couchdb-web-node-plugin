// #!/usr/bin/env babel-node
// -*- coding: utf-8 -*-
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
    ChangesStream, CouchDB, DatabaseError, State
} from '../../type'
import type {PostLoadServiceContext} from '../../indexParts/context'

import {
    afterEach, beforeEach, describe, expect, jest, test
} from '@jest/globals'

import {log} from '../../helper'
import {
    cancelChangesStreams, createChangesErrorHandler
} from '../../indexParts/changesStream'
// endregion
/**
 * Creates a mocked changes stream.
 * @returns Created changes stream mock.
 */
const createStream = (): ChangesStream & {cancel: jest.Mock} =>
    ({cancel: jest.fn()}) as unknown as ChangesStream & {cancel: jest.Mock}

describe('indexParts/changesStream', (): void => {
    beforeEach((): void => {
        jest.spyOn(log, 'warn').mockImplementation(() => Promise.resolve())
    })
    afterEach((): void => {
        jest.restoreAllMocks()
        jest.useRealTimers()
    })

    test('cancelChangesStreams', (): void => {
        const couchdb = {
            changesStream: createStream(),
            removeDanglingForeignKeysChangesStream: createStream(),
            updateForeignKeysChangesStream: createStream(),
            updateMaterializedViewsChangesStream: createStream()
        } as unknown as CouchDB

        cancelChangesStreams(couchdb)

        for (const stream of [
            couchdb.changesStream,
            couchdb.removeDanglingForeignKeysChangesStream,
            couchdb.updateForeignKeysChangesStream,
            couchdb.updateMaterializedViewsChangesStream
        ])
            expect((stream as unknown as {cancel: jest.Mock}).cancel)
                .toHaveBeenCalledTimes(1)

        // NOTE: Not existing optional streams are ignored.
        expect((): void => {
            cancelChangesStreams({} as CouchDB)
        }).not.toThrow()
    })

    describe('createChangesErrorHandler', (): void => {
        const error = {message: 'test'} as DatabaseError
        let couchdb: CouchDB
        let initialize: jest.Mock<() => Promise<void>>
        let restart: jest.Mock<(state: State) => Promise<void>>
        let state: State
        let streams: Array<{cancel: jest.Mock}>

        beforeEach((): void => {
            jest.useFakeTimers()

            streams = [
                createStream(),
                createStream(),
                createStream(),
                createStream()
            ]
            initialize = jest.fn(() => Promise.resolve())
            restart = jest.fn(() => Promise.resolve())
            couchdb = {
                changesStream: streams[0],
                removeDanglingForeignKeysChangesStream: streams[1],
                server: {restart},
                updateForeignKeysChangesStream: streams[2],
                updateMaterializedViewsChangesStream: streams[3]
            } as unknown as CouchDB
            state = {services: {couchdb}} as unknown as State
        })
        /**
         * Creates an error handler allowing two retries with waiting times of
         * three seconds to the power of the number of errors but at most five
         * seconds.
         * @returns Created error handler and error counter reset function.
         */
        const create = () => createChangesErrorHandler(
            {
                configuration: {changesStreamReinitializer: {
                    maximumRetryWaitingTimeInSeconds: 5,
                    retries: 2,
                    retryWaitingFactorInSeconds: 3
                }} as PostLoadServiceContext['configuration'],
                couchdb,
                state
            },
            initialize
        )
        /**
         * Expects given error handling to re-initialize after given waiting
         * time without restarting.
         * @param handling - Pending error handling.
         * @param waitingTimeInSeconds - Expected waiting time.
         */
        const expectReinitializationAfter = async (
            handling: Promise<void>, waitingTimeInSeconds: number
        ): Promise<void> => {
            const numberOfInitializations = initialize.mock.calls.length

            await jest.advanceTimersByTimeAsync(
                waitingTimeInSeconds * 1000 - 1
            )
            expect(initialize).toHaveBeenCalledTimes(numberOfInitializations)

            await jest.advanceTimersByTimeAsync(1)
            await handling
            expect(initialize)
                .toHaveBeenCalledTimes(numberOfInitializations + 1)
            expect(restart).not.toHaveBeenCalled()
        }

        test('retries with increasing waiting times', async (
        ): Promise<void> => {
            const {handleError} = create()

            await expectReinitializationAfter(handleError(error), 3)
            // NOTE: Limited by the maximum waiting time.
            await expectReinitializationAfter(handleError(error), 5)

            for (const stream of streams)
                expect(stream.cancel).not.toHaveBeenCalled()
        })
        test('restarts after too many errors', async (): Promise<void> => {
            const {handleError} = create()

            await expectReinitializationAfter(handleError(error), 3)
            await expectReinitializationAfter(handleError(error), 5)

            await handleError(error)

            expect(restart).toHaveBeenCalledTimes(1)
            expect(restart).toHaveBeenCalledWith(state)
            // NOTE: All streams (also the foreign key ones) get cancelled.
            for (const stream of streams)
                expect(stream.cancel).toHaveBeenCalledTimes(1)
            expect(initialize).toHaveBeenCalledTimes(3)

            // NOTE: The error counter starts again after a restart.
            restart.mockClear()
            await expectReinitializationAfter(handleError(error), 3)
        })
        test('reinitializes without local server', async (
        ): Promise<void> => {
            delete (couchdb.server as Partial<CouchDB['server']>).restart
            const {handleError} = create()

            await expectReinitializationAfter(handleError(error), 3)
            await expectReinitializationAfter(handleError(error), 5)
            // NOTE: Waits the maximum time instead of restarting.
            await expectReinitializationAfter(handleError(error), 5)

            for (const stream of streams)
                expect(stream.cancel).toHaveBeenCalledTimes(1)

            // NOTE: The error counter starts again.
            await expectReinitializationAfter(handleError(error), 3)
        })
        test('reinitializes after failing restart', async (
        ): Promise<void> => {
            restart.mockImplementation(() => Promise.reject(new Error('A')))
            const {handleError} = create()

            await expectReinitializationAfter(handleError(error), 3)
            await expectReinitializationAfter(handleError(error), 5)

            await handleError(error)

            expect(restart).toHaveBeenCalledTimes(1)
            expect(initialize).toHaveBeenCalledTimes(3)
        })
        test('resetNumberOfErrors', async (): Promise<void> => {
            const {handleError, resetNumberOfErrors} = create()

            await expectReinitializationAfter(handleError(error), 3)
            await expectReinitializationAfter(handleError(error), 5)

            // NOTE: Processed changes indicate a working stream again.
            resetNumberOfErrors()

            await expectReinitializationAfter(handleError(error), 3)
        })
    })
})
