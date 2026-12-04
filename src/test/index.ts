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
    Configuration, Model, Models, ServicePromises, Services, State
} from '../type'

import type {Mapping} from 'clientnode'

import {copy} from 'clientnode'
import {pluginAPI} from 'web-node'
import webNodePackageConfiguration from 'web-node/package.json'

import {describe, expect, jest, test} from '@jest/globals'
import {
    loadService, postLoadService, preLoadService, shouldExit
} from '../index'
import {log} from '../helper'
import packageConfiguration from '../../package.json'
// endregion
describe('index', (): void => {
    // region prepare environment
    const configuration = {
        ...copy(webNodePackageConfiguration.webNode),
        ...copy(packageConfiguration.webNode)
    } as
        unknown as
        Configuration
    configuration.couchdb.attachAutoRestarter = false
    // endregion
    // region tests
    test('preLoadService', async (): Promise<void> => {
        const services: Services = {} as Services

        await expect(preLoadService({
            configuration,
            data: undefined,
            hook: 'preLoadService',
            pluginAPI,
            plugins: [],
            services
        }))
            .resolves
            .toBeUndefined()
        expect(services).toHaveProperty('couchdb.validateDocument')
    })
    test('loadService', (): Promise<void> =>
        expect(loadService({
            configuration,
            data: undefined,
            hook: 'loadService',
            pluginAPI,
            plugins: [],
            servicePromises: {} as ServicePromises,
            services: {couchdb: {
                connection: null, server: {}
            } as unknown as Services['couchdb']}
        })).resolves.toStrictEqual({couchdb: null})
    )
    test('postLoadService', (): Promise<void> =>
        expect(postLoadService({
            configuration,
            data: undefined,
            hook: 'postLoadService',
            pluginAPI,
            plugins: [],
            servicePromises: {} as ServicePromises,
            services: {couchdb: {
                connection: null, server: {}
            } as unknown as Services['couchdb']}
        })).resolves.toBeUndefined()
    )
    test(
        'shouldExit',
        async (): Promise<void> => {
            let testValue = 0
            const services: Services = {couchdb: {
                connection: {close: () => {
                    testValue += 1
                }},
                server: {
                    process: {close: () => {
                        testValue += 1
                    }},
                    runner: {
                        packages: [] as Array<string>
                    }
                }
            } as Services['couchdb']}

            await expect(shouldExit({
                configuration,
                data: undefined,
                hook: 'shouldExit',
                pluginAPI,
                plugins: [],
                servicePromises: {} as ServicePromises,
                services
            })).resolves.toBeUndefined()
            expect(services).toStrictEqual({})
            expect(testValue).toStrictEqual(2)
        },
        60 * 1000
    )
    describe('loadService configuration checks', (): void => {
        /**
         * Runs "loadService" against a mocked database connector which
         * accepts every request so only given configuration matters.
         * @param entities - Models to check.
         * @param users - Database users to ensure presence for.
         * @param calls - Optional list to record connector calls into.
         * @param existingDocuments - Documents the mocked connector returns
         * by id.
         * @returns Promise resolving or rejecting like "loadService".
         */
        const loadWithModels = (
            entities: Models,
            users: Configuration['couchdb']['users'] = [],
            calls: Array<string> = [],
            existingDocuments: Mapping<object> = {}
        ): Promise<unknown> => {
            const localConfiguration = copy(configuration)
            const config = localConfiguration.couchdb

            config.ensureAdminPresence = false
            config.ensureSecuritySettingsPresence = false
            config.ensureUserPresence = users.length > 0
            config.users = users
            config.model.updateConfiguration = false
            config.model.updateValidation = true
            config.model.entities = {
                ...config.model.entities, ...entities
            } as unknown as typeof config.model.entities
            localConfiguration.core.debug = true

            class Connector {
                closed = false
                name: string
                /**
                 * Derives the connector's database name from given url.
                 * @param url - Database url.
                 */
                constructor(url: string) {
                    this.name = url.substring(url.lastIndexOf('/') + 1)
                }
                /**
                 * Records given call.
                 * @param call - Call description.
                 * @returns Promise rejecting if the connection is closed and
                 * resolving otherwise.
                 */
                record(call: string): Promise<void> {
                    calls.push(`${this.name}.${call}`)

                    return this.closed ?
                        Promise.reject(new Error('database is closed')) :
                        Promise.resolve()
                }
                /**
                 * Mocks listing all documents.
                 * @returns Promise resolving to an empty result.
                 */
                allDocs(): Promise<unknown> {
                    return this.record('allDocs').then(() => ({rows: []}))
                }
                /**
                 * Records closing the connection and marks it as closed.
                 * @returns Promise resolving when closed.
                 */
                close(): Promise<void> {
                    calls.push(`${this.name}.close`)
                    this.closed = true

                    return Promise.resolve()
                }
                /**
                 * Mocks retrieving a document from given existing ones.
                 * @param id - Document id.
                 * @returns Promise resolving to the existing document or
                 * rejecting with a "not_found" error.
                 */
                get(id: string): Promise<unknown> {
                    return this.record(`get:${id}`).then(() => {
                        if (Object.prototype.hasOwnProperty.call(
                            existingDocuments, id
                        ))
                            return existingDocuments[id]

                        // NOTE: Mimics PouchDB's plain error object.
                        /* eslint-disable-next-line
                            no-throw-literal,
                            @typescript-eslint/only-throw-error
                        */
                        throw {name: 'not_found'}
                    })
                }
                /**
                 * Mocks storing given document.
                 * @param properties - Document to store.
                 * @param properties._id - Document id.
                 * @returns Promise resolving to a success response.
                 */
                put({_id: id}: {_id: string}): Promise<unknown> {
                    return this.record(`put:${id}`).then(() => ({ok: true}))
                }
                /**
                 * Mocks the plugin installation.
                 */
                installCouchDBWebNodePlugin(): void {
                    // Nothing to install.
                }
                /**
                 * Mocks the max listeners configuration.
                 */
                setMaxListeners(): void {
                    // Nothing to configure.
                }
            }

            return loadService({
                configuration: localConfiguration,
                data: undefined,
                hook: 'loadService',
                pluginAPI,
                plugins: [],
                servicePromises: {} as ServicePromises,
                services: {couchdb: {connector: Connector, server: {}}}
            } as unknown as State)
        }
        const invalidConstraintModel = {
            _constraintExpressions: [{description: '+', evaluation: 'true'}]
        } as unknown as Model

        test('invalid model constraint description', (): Promise<void> =>
            expect(loadWithModels({
                InvalidConstraintModel: invalidConstraintModel
            })).rejects.toThrow(
                new RegExp(
                    '^Specified constraint description "\\+" for model ' +
                    '"InvalidConstraintModel" doesn\'t compile: '
                )
            )
        )
        test('invalid property constraint description', (): Promise<void> =>
            expect(loadWithModels({InvalidConstraintModel: {
                a: {constraintExecution: {
                    description: 'return +', evaluation: 'return true'
                }}
            } as unknown as Model})).rejects.toThrow(
                new RegExp(
                    '^Specified constraint description "return \\+" for ' +
                    'model "InvalidConstraintModel" in property "a" as ' +
                    '"constraintExecution" doesn\'t compile: '
                )
            )
        )
        test('ensure presence of multiple users', async (
        ): Promise<void> => {
            const calls: Array<string> = []

            // Invalid constraint stops loading right after user handling.
            await expect(loadWithModels(
                {InvalidConstraintModel: invalidConstraintModel},
                [
                    {name: 'a', password: 'a', roles: []},
                    {name: 'b', password: 'b', roles: []}
                ],
                calls
            )).rejects.toThrow(/^Specified constraint description /)

            expect(calls.filter((call) => call.startsWith('_users.')))
                .toStrictEqual([
                    '_users.get:org.couchdb.user:a',
                    '_users.put:org.couchdb.user:a',
                    '_users.get:org.couchdb.user:b',
                    '_users.put:org.couchdb.user:b',
                    '_users.close'
                ])
        })
        test('ensure matching passwords and roles of present users', async (
        ): Promise<void> => {
            const calls: Array<string> = []
            const warn = jest.spyOn(log, 'warn')
                .mockImplementation(() => Promise.resolve())
            const storedCredentials = {
                // eslint-disable-next-line camelcase
                derived_key: '42ae3fca566a7f38dfe9f3090a5d741ead5e9ec0',
                iterations: 10,
                // eslint-disable-next-line camelcase
                password_scheme: 'pbkdf2',
                salt: 'salt2'
            }

            await expect(loadWithModels(
                {InvalidConstraintModel: invalidConstraintModel},
                [
                    // Matching password and roles: nothing to do.
                    {name: 'a', password: 'secret', roles: ['x', 'y']},
                    // Mismatching password: update.
                    {name: 'b', password: 'other', roles: []},
                    // No stored credentials: update.
                    {name: 'c', password: 'secret', roles: []},
                    // No configured password: neither create nor update.
                    {name: 'd', password: '', roles: []},
                    {name: 'e', password: '', roles: []},
                    // Mismatching roles: update.
                    {name: 'f', password: 'secret', roles: ['x']}
                ],
                calls,
                {
                    'org.couchdb.user:a': {
                        _id: 'org.couchdb.user:a',
                        ...storedCredentials,
                        roles: ['y', 'x']
                    },
                    'org.couchdb.user:b': {
                        _id: 'org.couchdb.user:b',
                        ...storedCredentials,
                        roles: []
                    },
                    'org.couchdb.user:c': {_id: 'org.couchdb.user:c'},
                    'org.couchdb.user:d': {_id: 'org.couchdb.user:d'},
                    'org.couchdb.user:f': {
                        _id: 'org.couchdb.user:f',
                        ...storedCredentials,
                        roles: ['x', 'manual']
                    }
                }
            )).rejects.toThrow(/^Specified constraint description /)

            expect(calls.filter((call) => call.startsWith('_users.')))
                .toStrictEqual([
                    '_users.get:org.couchdb.user:a',
                    '_users.get:org.couchdb.user:b',
                    '_users.put:org.couchdb.user:b',
                    '_users.get:org.couchdb.user:c',
                    '_users.put:org.couchdb.user:c',
                    '_users.get:org.couchdb.user:f',
                    '_users.put:org.couchdb.user:f',
                    '_users.close'
                ])

            const warnings = warn.mock.calls.map(
                (parameters: Array<unknown>): string => parameters.join(' ')
            )
            warn.mockRestore()
            expect(warnings).toStrictEqual(['d', 'e'].map((name: string) =>
                expect.stringContaining(
                    `Database user "${name}" has no password configured`
                )
            ))
        })
    })
    // endregion
})
