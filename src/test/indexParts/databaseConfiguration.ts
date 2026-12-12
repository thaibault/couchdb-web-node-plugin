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
import type {Mapping} from 'clientnode'

import type {CouchDB} from '../../type'
import type {LoadServiceContext} from '../../indexParts/context'

import {globalContext} from 'clientnode'
import {
    afterEach, beforeEach, describe, expect, jest, test
} from '@jest/globals'

import {log} from '../../helper'
import {
    applyDatabaseConfiguration, ensureSecuritySettings
} from '../../indexParts/databaseConfiguration'
// endregion
type FetchMock = jest.Mock<(url: string, options?: RequestInit) => unknown>

describe('indexParts/databaseConfiguration', (): void => {
    let originalFetch: typeof globalContext.fetch
    let fetch: FetchMock
    let error: ReturnType<typeof jest.spyOn>
    let warn: ReturnType<typeof jest.spyOn>
    beforeEach((): void => {
        // NOTE: Other tests may replace the implementation in between.
        originalFetch = globalContext.fetch
        jest.spyOn(log, 'info').mockImplementation(() => Promise.resolve())
        error = jest.spyOn(log, 'error')
            .mockImplementation(() => Promise.resolve())
        warn = jest.spyOn(log, 'warn')
            .mockImplementation(() => Promise.resolve())
    })
    afterEach((): void => {
        globalContext.fetch = originalFetch
        jest.restoreAllMocks()
    })
    /**
     * Replaces the global fetch implementation with given one.
     * @param implementation - Fetch implementation to use.
     */
    const mockFetch = (
        implementation: (url: string, options?: RequestInit) => unknown
    ): void => {
        fetch = jest.fn(implementation)
        globalContext.fetch = fetch as unknown as typeof globalContext.fetch
    }

    describe('applyDatabaseConfiguration', (): void => {
        const authorizationHeader = {Authorization: 'Basic test'}
        /**
         * Applies given runner configuration.
         * @param runner - Runner to configure the database server of.
         * @param updateConfiguration - Whether to update the configuration.
         * @returns Promise resolving when finished.
         */
        const apply = (
            runner: object, updateConfiguration = true
        ): Promise<void> => applyDatabaseConfiguration({
            authorizationHeader,
            configuration: {couchdb: {model: {updateConfiguration}}} as
                unknown as
                LoadServiceContext['configuration'],
            couchdb: {server: {runner}} as unknown as CouchDB,
            urlPrefix: 'http://server'
        })
        const binaryRunner = {configuration: {
            prefixes: ['', 'node/a'],
            values: {
                'section/number': 3, 'section/other': 3, 'section/same': 'value'
            }
        }}

        test('skips in-place servers and disabled updates', async (
        ): Promise<void> => {
            mockFetch(() => Promise.resolve({ok: true}))

            await apply({packages: ['express-pouchdb']})
            await apply(binaryRunner, false)

            expect(fetch).not.toHaveBeenCalled()
        })
        test('applies changed values only', async (): Promise<void> => {
            mockFetch((url: string, options?: RequestInit) => {
                if (options?.method === 'PUT')
                    return Promise.resolve({ok: true})

                // NOTE: CouchDB answers JSON encoded strings.
                if (url.endsWith('/same'))
                    return Promise.resolve({
                        json: () => Promise.resolve('value'), ok: true
                    })

                if (url.endsWith('/number'))
                    return Promise.resolve({
                        json: () => Promise.resolve('3'), ok: true
                    })

                return Promise.resolve({
                    json: () => Promise.resolve('2'), ok: true
                })
            })

            await apply(binaryRunner)

            const puts = fetch.mock.calls.filter(
                ([, options]) => options?.method === 'PUT'
            )
            expect(puts).toStrictEqual(['', '/node/a'].map((prefix) => [
                `http://server${prefix}/section/other`,
                {
                    body: '"3"',
                    headers: authorizationHeader,
                    method: 'PUT'
                }
            ]))
            // NOTE: Each value is checked once per prefix.
            expect(fetch).toHaveBeenCalledTimes(6 + puts.length)
            expect(fetch).toHaveBeenCalledWith(
                'http://server/section/same', {headers: authorizationHeader}
            )
        })
        test('reports unavailable and failing configurations', async (
        ): Promise<void> => {
            mockFetch((url: string, options?: RequestInit) => {
                if (options?.method === 'PUT')
                    return Promise.reject(new Error('put failed'))

                if (url.includes('/node/a/'))
                    return Promise.resolve({ok: false, status: 404})

                if (url.endsWith('/same'))
                    return Promise.reject(new Error('get failed'))

                return Promise.resolve({
                    json: () => Promise.reject(new Error('json failed')),
                    ok: true
                })
            })

            await apply(binaryRunner)

            // NOTE: Not existing configurations are not created.
            expect(fetch.mock.calls.filter(
                ([url, options]) =>
                    options?.method === 'PUT' && url.includes('/node/a/')
            )).toHaveLength(0)
            // NOTE: Values which could not be checked are applied anyway.
            expect(fetch).toHaveBeenCalledWith(
                'http://server/section/other',
                {body: '"3"', headers: authorizationHeader, method: 'PUT'}
            )
            expect(warn).toHaveBeenCalledTimes(3)
            expect(error).toHaveBeenCalledTimes(2)
        })
    })

    describe('ensureSecuritySettings', (): void => {
        const headers = {Accept: 'application/json'}
        /**
         * Creates a configuration with given security settings.
         * @param security - Security settings to configure.
         * @param ensureSecuritySettingsPresence - Whether to apply them.
         * @returns Created configuration.
         */
        const createConfiguration = (
            security: Mapping<object>, ensureSecuritySettingsPresence = true
        ) => ({couchdb: {
            admin: {name: 'admin', password: 'secret'},
            ensureSecuritySettingsPresence,
            security
        }} as unknown as LoadServiceContext['configuration'])
        /**
         * Mocks a session and security endpoint.
         * @param ok - Whether security updates succeed.
         */
        const mockServer = (ok = true): void => {
            mockFetch((url: string) => Promise.resolve(
                url.endsWith('/_session') ?
                    {headers: {get: () => 'session cookie'}} :
                    {ok, statusText: 'Forbidden'}
            ))
        }

        test('skips disabled security settings', async (): Promise<void> => {
            mockServer()

            await ensureSecuritySettings({
                configuration: createConfiguration({}, false),
                headers,
                urlPrefix: 'http://server'
            })

            expect(fetch).not.toHaveBeenCalled()
        })
        test('applies security settings with defaults', async (
        ): Promise<void> => {
            mockServer()
            const users = {members: {names: [], roles: ['users']}}

            await ensureSecuritySettings({
                configuration: createConfiguration({
                    _default: {
                        admins: {names: ['admin'], roles: ['_admin']},
                        members: {names: ['guest'], roles: ['user']}
                    },
                    _users: users,
                    application: {members: {roles: ['reader']}}
                }),
                headers,
                urlPrefix: 'http://server'
            })

            expect(fetch).toHaveBeenCalledWith(
                'http://server/_session',
                {
                    body: JSON.stringify({name: 'admin', password: 'secret'}),
                    headers,
                    method: 'POST'
                }
            )

            const securityHeaders = {...headers, Cookie: 'session cookie'}
            // NOTE: The users database gets no defaults.
            expect(fetch).toHaveBeenCalledWith(
                'http://server/_users/_security',
                {
                    body: JSON.stringify(users),
                    headers: securityHeaders,
                    method: 'PUT'
                }
            )
            expect(fetch).toHaveBeenCalledWith(
                'http://server/application/_security',
                {
                    body: JSON.stringify({
                        members: {
                            roles: ['user', 'reader'], names: ['guest']
                        },
                        admins: {names: ['admin'], roles: ['_admin']}
                    }),
                    headers: securityHeaders,
                    method: 'PUT'
                }
            )
            expect(fetch).toHaveBeenCalledTimes(3)
        })
        test('reports failing security updates', async (): Promise<void> => {
            mockServer(false)

            await ensureSecuritySettings({
                configuration: createConfiguration(
                    {_default: {}, application: {}}
                ),
                headers,
                urlPrefix: 'http://server'
            })

            expect(error).toHaveBeenCalledTimes(1)
        })
    })
})
