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
    Configuration, CouchDB, InPlaceRunner, LocalDatabaseConfiguration, State
} from '../type'
import type {Express} from 'express-serve-static-core'
import {createServer} from 'net'

import {copy, NOOP} from 'clientnode'
import {
    testEachResolvedPromiseAgainstSameExpectation
} from 'clientnode/test-helper'
import PouchDBMemoryPlugin from 'pouchdb-adapter-memory'
import PouchDBFindPlugin from 'pouchdb-find'
import PouchDB from 'pouchdb-node'
import {pluginAPI} from 'web-node'
import webNodePackageConfiguration from 'web-node/package.json' with {
    type: 'json'
}

import {describe, expect, jest, test} from '@jest/globals'

import expressUtilities from '../loadExpress'
import packageConfiguration from '../../package.json'
import {isMatchingPassword, restart, start, stop} from '../server'
// endregion
jest.setTimeout(
    2 * packageConfiguration.webNode.couchdb.closeTimeoutInSeconds * 1000
)

describe('server', (): void => {
    // region prepare environment
    const configuration = {
        ...copy(webNodePackageConfiguration.webNode),
        ...copy(packageConfiguration.webNode)
    } as
        unknown as
        Configuration
    const config = configuration.couchdb

    config.closeTimeoutInSeconds = 10
    config.connector.fetch.timeout = config.closeTimeoutInSeconds * 1000
    config.databaseName = 'server-test'
    // endregion
    // region tests
    test('start/restart/stop', async (): Promise<void> => {
        const connector = PouchDB
            .plugin(PouchDBMemoryPlugin)
            .plugin(PouchDBFindPlugin)
            .defaults({
                adapter: 'memory',
                logPath: '/dev/null',
                // eslint-disable-next-line camelcase
                skip_setup: true
            } as LocalDatabaseConfiguration) as typeof PouchDB
        const service = {
            backendConnector: connector,
            connector,
            connection: new connector(config.databaseName),
            server: {
                runner: {packages: ['express', 'express-pouchdb']} as
                    InPlaceRunner,
                resolve: NOOP
            }
        } as CouchDB
        const state = {
            configuration,
            pluginAPI,
            plugins: [],
            services: {couchdb: service}
        } as unknown as State

        if (global.COUCHDB_WEBNODE_PLUGIN_EXPRESS_INSTANCES) {
            state.services.couchdb.server.expressInstance =
                global.COUCHDB_WEBNODE_PLUGIN_EXPRESS_INSTANCES.express as
                    Express
            state.services.couchdb.server.expressPouchDBInstance =
                global.COUCHDB_WEBNODE_PLUGIN_EXPRESS_INSTANCES.pouchDB as
                    Express
        }

        await expect(start(state, expressUtilities)).resolves.toBeUndefined()

        global.COUCHDB_WEBNODE_PLUGIN_EXPRESS_INSTANCES = {
            express: state.services.couchdb.server.expressInstance,
            pouchDB: state.services.couchdb.server.expressPouchDBInstance
        }

        await expect(restart(state, true, expressUtilities))
            .resolves.toBeUndefined()

        await expect(stop({couchdb: service}, configuration, true))
            .resolves.toBeUndefined()

        // NOTE: An occupied port lets the start fail instead of hanging.
        const blocker = createServer()
        await new Promise<void>((resolve) => {
            blocker.listen(config.runner.port, resolve)
        })
        try {
            await expect(start(state, expressUtilities))
                .rejects.toHaveProperty('code', 'EADDRINUSE')
        } finally {
            await new Promise((resolve) => {
                blocker.close(resolve)
            })
        }
    })
    /* eslint-disable camelcase -- CouchDB "_users" document fields. */
    testEachResolvedPromiseAgainstSameExpectation<typeof isMatchingPassword>(
        'isMatchingPassword',
        isMatchingPassword,
        true,

        [
            {
                derived_key:
                    '99f95dc5881b3f96a6d1f73d6156b2f6' +
                    '477035edc01114054264db51b906e60e',
                iterations: 10,
                password_scheme: 'pbkdf2',
                pbkdf2_prf: 'sha256',
                salt: 'salt1'
            },
            'secret'
        ],
        [
            {
                derived_key: '42ae3fca566a7f38dfe9f3090a5d741ead5e9ec0',
                iterations: 10,
                password_scheme: 'pbkdf2',
                salt: 'salt2'
            },
            'secret'
        ],
        [
            {
                password_scheme: 'simple',
                password_sha: '3f6f7e55c5abed5d4c15f0514b7e62d4c90acdab',
                salt: 'salt3'
            },
            'secret'
        ]
    )
    testEachResolvedPromiseAgainstSameExpectation<typeof isMatchingPassword>(
        'isMatchingPassword',
        isMatchingPassword,
        false,

        [
            {
                derived_key: '42ae3fca566a7f38dfe9f3090a5d741ead5e9ec0',
                iterations: 10,
                password_scheme: 'pbkdf2',
                salt: 'salt2'
            },
            'other'
        ],
        [
            {
                password_scheme: 'simple',
                password_sha: '3f6f7e55c5abed5d4c15f0514b7e62d4c90acdab',
                salt: 'salt3'
            },
            'other'
        ]
    )
    testEachResolvedPromiseAgainstSameExpectation<typeof isMatchingPassword>(
        'isMatchingPassword',
        isMatchingPassword,
        null,

        [{}, 'secret'],
        [{password_scheme: 'pbkdf2', salt: 'salt'}, 'secret'],
        [{password_scheme: 'unknown', salt: 'salt'}, 'secret'],
        [
            {
                derived_key: '42ae3fca566a7f38dfe9f3090a5d741ead5e9ec0',
                iterations: 10,
                password_scheme: 'pbkdf2',
                pbkdf2_prf: 'unknown',
                salt: 'salt2'
            },
            'secret'
        ]
    )
    /* eslint-enable camelcase */
    // endregion
})
