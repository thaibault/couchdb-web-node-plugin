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
import type {CoreConfiguration, CouchDB} from '../../type'

import {copy} from 'clientnode'
import {describe, expect, test} from '@jest/globals'

import {createConnectors} from '../../indexParts/runner'
import packageConfiguration from '../../../package.json'
// endregion
describe('indexParts/runner', (): void => {
    const configuration = copy(packageConfiguration.webNode.couchdb) as
        unknown as
        CoreConfiguration

    test('createConnectors without runner', (): void => {
        // NOTE: E.g. using a remote database server.
        const couchdb = {server: {}} as CouchDB

        createConnectors({configuration, couchdb})

        expect(couchdb.backendConnector).toBeDefined()
        expect(couchdb.connector).toBeDefined()
    })
    test('createConnectors with binary runner', (): void => {
        const couchdb = {server: {runner: {configuration: {values: {
            'couchdb/database_dir': '/tmp/database'
        }}}}} as unknown as CouchDB

        createConnectors({configuration, couchdb})

        expect(couchdb.backendConnector).toBeDefined()
        expect(couchdb.connector).toBeDefined()
    })
})
