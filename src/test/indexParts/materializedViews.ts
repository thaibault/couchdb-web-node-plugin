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
    ChangesResponseChange, ChangesStream, Configuration, CouchDB
} from '../../type'
import type {
    LoadServiceContext, PostLoadServiceContext
} from '../../indexParts/context'

import {
    afterEach, beforeEach, describe, expect, jest, test
} from '@jest/globals'

import {log} from '../../helper'
import {
    addMaterializedViewsReinitialization,
    attachMaterializedViewsUpdater,
    createMaterializedViewsChangesStream
} from '../../indexParts/materializedViews'
import packageConfiguration from '../../../package.json'
// endregion
const specialNames = (
    packageConfiguration.webNode.couchdb as unknown as
        Configuration['couchdb']
).model.property.name.special
const {id: idName, type: typeName} = specialNames

const USER_QUERY = {selector: {[typeName]: 'User'}}
const MATERIALIZED_VIEWS = {
    Statistics: {
        all: {query: USER_QUERY},
        broken: {
            initialMapperExpression: 'not existing',
            query: USER_QUERY,
            updateExpression: 'not existing'
        },
        numberOfUsers: {
            initialMapperExpression: 'data.length',
            query: USER_QUERY,
            updateExpression:
                'document?.[\'' + typeName + '\'] === \'User\' ? ' +
                '(deleted ? -1 : 1) : undefined'
        }
    }
}

describe('indexParts/materializedViews', (): void => {
    let warn: ReturnType<typeof jest.spyOn>
    beforeEach((): void => {
        jest.spyOn(log, 'info').mockImplementation(() => Promise.resolve())
        warn = jest.spyOn(log, 'warn')
            .mockImplementation(() => Promise.resolve())
    })
    afterEach((): void => {
        jest.restoreAllMocks()
    })

    test('addMaterializedViewsReinitialization', async (
    ): Promise<void> => {
        const users = [{[typeName]: 'User'}, {[typeName]: 'User'}]
        const find = jest.fn((_query: object) => Promise.resolve({docs: users}))
        const put = jest.fn((_document: object) => Promise.resolve())
        const couchdb = {connection: {find, put}} as unknown as CouchDB

        addMaterializedViewsReinitialization({
            configuration: {couchdb: {
                materializedViews: MATERIALIZED_VIEWS
            }} as unknown as LoadServiceContext['configuration'],
            couchdb,
            specialNames
        })
        await couchdb.reinitializeMaterializedViews?.()

        expect(find).toHaveBeenCalledWith(USER_QUERY)
        expect(put).toHaveBeenCalledTimes(1)
        expect(put).toHaveBeenCalledWith({
            [idName]: 'Statistics',
            [typeName]: 'Statistics',
            all: users,
            numberOfUsers: 2
        })
        // NOTE: Broken expressions are reported but do not stop.
        expect(warn).toHaveBeenCalledTimes(1)
    })

    describe('createMaterializedViewsChangesStream', (): void => {
        /**
         * Creates a context with given materialized views.
         * @param materializedViews - Materialized views to configure.
         * @param changes - Mocked changes function of the connection.
         * @returns Created context.
         */
        const createContext = (
            materializedViews: object,
            changes: jest.Mock<(options: object) => unknown>
        ) => ({
            configuration: {
                materializedViews,
                updateMaterializedViewsChangesStream: {live: true}
            } as unknown as PostLoadServiceContext['configuration'],
            couchdb: {
                connection: {changes},
                lastUpdateMaterializedViewsChangesSequenceIdentifier: 5
            } as unknown as CouchDB,
            specialNames
        })

        test('without views', (): void => {
            const changes = jest.fn((_options: object): unknown => undefined)
            const context = createContext({}, changes)

            createMaterializedViewsChangesStream(context)

            expect(changes).not.toHaveBeenCalled()
            expect(context.couchdb.updateMaterializedViewsChangesStream)
                .toBeUndefined()
        })
        test('with views', (): void => {
            const stream = {} as ChangesStream
            const changes = jest.fn((_options: object): unknown => stream)
            const context = createContext(MATERIALIZED_VIEWS, changes)

            createMaterializedViewsChangesStream(context)

            expect(changes).toHaveBeenCalledWith({
                live: true,
                // NOTE: Continues at the last processed change.
                since: 5,
                selector: {$and: [
                    // NOTE: View documents themselves are excluded.
                    {[idName]: {$ne: 'Statistics'}},
                    {$or: [
                        USER_QUERY.selector,
                        USER_QUERY.selector,
                        USER_QUERY.selector
                    ]}
                ]}
            })
            expect(context.couchdb.updateMaterializedViewsChangesStream)
                .toBe(stream)
        })
    })

    describe('attachMaterializedViewsUpdater', (): void => {
        let couchdb: CouchDB
        let emitChange: (change: ChangesResponseChange) => Promise<void>
        let put: jest.Mock<(document: object) => Promise<void>>
        let resetNumberOfErrors: jest.Mock

        beforeEach((): void => {
            put = jest.fn((_document: object) => Promise.resolve())
            resetNumberOfErrors = jest.fn()
            couchdb = {
                connection: {put},
                updateMaterializedViewsChangesStream: {
                    on: (
                        _event: string,
                        listener: (
                            change: ChangesResponseChange
                        ) => Promise<void>
                    ) => {
                        emitChange = listener
                    }
                }
            } as unknown as CouchDB

            attachMaterializedViewsUpdater({
                configuration: {
                    materializedViews: MATERIALIZED_VIEWS
                } as unknown as PostLoadServiceContext['configuration'],
                couchdb,
                resetNumberOfErrors,
                specialNames
            })
        })
        /**
         * Creates a change of given document.
         * @param seq - Sequence identifier of the change.
         * @param document - Changed document.
         * @param deleted - Whether the document has been deleted.
         * @returns Created change.
         */
        const createChange = (
            seq: number, document: object, deleted = false
        ): ChangesResponseChange => ({
            changes: [],
            deleted,
            doc: document,
            id: 'a',
            seq
        } as unknown as ChangesResponseChange)

        test('updates views', async (): Promise<void> => {
            await emitChange(createChange(1, {[typeName]: 'User'}))

            expect(resetNumberOfErrors).toHaveBeenCalledTimes(1)
            expect(put).toHaveBeenCalledWith(
                {[idName]: 'Statistics', numberOfUsers: 1}
            )
            expect(couchdb.lastUpdateMaterializedViewsChangesSequenceIdentifier)
                .toStrictEqual(1)
            // NOTE: The broken update expression is reported.
            expect(warn).toHaveBeenCalledTimes(1)

            await emitChange(createChange(2, {[typeName]: 'User'}, true))
            expect(put).toHaveBeenLastCalledWith(
                {[idName]: 'Statistics', numberOfUsers: -1}
            )
        })
        test('skips unchanged views', async (): Promise<void> => {
            await emitChange(createChange(3, {[typeName]: 'Other'}))

            expect(put).not.toHaveBeenCalled()
            expect(couchdb.lastUpdateMaterializedViewsChangesSequenceIdentifier)
                .toStrictEqual(3)
        })
        test('reports failing updates', async (): Promise<void> => {
            put.mockImplementation(() => Promise.reject(new Error('failed')))

            await emitChange(createChange(4, {[typeName]: 'User'}))

            expect(warn).toHaveBeenLastCalledWith(
                'Updating view failed:', new Error('failed')
            )
            // NOTE: The change counts as processed nevertheless.
            expect(couchdb.lastUpdateMaterializedViewsChangesSequenceIdentifier)
                .toStrictEqual(4)
        })
    })
})
