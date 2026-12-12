// -*- coding: utf-8 -*-
/** @module indexParts/runner */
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
    BinaryRunner, InPlaceRunner, LocalDatabaseConfiguration
} from '../type'

import {isFile} from 'clientnode'
import {resolve} from 'path'
import PouchDBMemoryPlugin from 'pouchdb-adapter-memory'
import PouchDBFindPlugin from 'pouchdb-find'
import PouchDB from 'pouchdb-node'
import PouchDBValidationPlugin from 'pouchdb-validation'

import {getConnectorOptions, getPouchDBPlugin, log} from '../helper'

import type {PreLoadServiceContext} from './context'
// endregion
/**
 * Searches for an available database server variant (in-place packages or
 * binaries) and registers it as runner.
 * @param context - Values to act on.
 * @returns A promise resolving when finished.
 */
export const determineRunner = async (
    context: Pick<PreLoadServiceContext, 'configuration' | 'couchdb'>
): Promise<void> => {
    const {configuration, couchdb} = context

    const triedPaths: Array<string> = []
    let runnerFound = false
    for (const runner of (
        [] as Array<BinaryRunner | InPlaceRunner>
    ).concat(configuration.runner.variants)) {
        if ((runner as InPlaceRunner).packages) {
            const inPlaceRunner = runner as InPlaceRunner
            runnerFound = true
            for (const name of inPlaceRunner.packages)
                try {
                    await eval(`import('${name}')`)
                } catch (_error) {
                    runnerFound = false
                    break
                }

            if (runnerFound) {
                couchdb.server.runner = inPlaceRunner
                break
            }

            continue
        }

        const binaryRunner = runner as BinaryRunner

        for (const directoryPath of (
            ([] as Array<string>).concat(binaryRunner.locations)
        )) {
            for (const name of (
                ([] as Array<string>).concat(binaryRunner.names)
            )) {
                const binaryFilePath: string = resolve(directoryPath, name)
                triedPaths.push(binaryFilePath)

                if (await isFile(binaryFilePath)) {
                    binaryRunner.binaryFilePath = binaryFilePath
                    couchdb.server.runner = binaryRunner
                    runnerFound = true

                    break
                }
            }

            if (runnerFound)
                break
        }

        if (runnerFound)
            break
    }

    if (!runnerFound)
        void log.info(
            'No couchdb runner found via files in one of the following',
            `locations: "${triedPaths.join('", "')}". Running pouchdb`,
            'locally.'
        )
}
/**
 * Creates the backend and the client connector if not done yet.
 * @param context - Values to act on.
 */
export const createConnectors = (
    context: Pick<PreLoadServiceContext, 'configuration' | 'couchdb'>
): void => {
    const {configuration, couchdb} = context

    if (!Object.prototype.hasOwnProperty.call(couchdb, 'connector')) {
        /*
            NOTE: Without any runner (e.g. using a remote database server)
            there is no runner specific backend configuration.
        */
        const runnerConfiguration = (
            Object.prototype.hasOwnProperty.call(couchdb.server, 'runner') ?
                couchdb.server.runner.configuration :
                undefined
        ) as Partial<BinaryRunner['configuration']> | undefined
        const backendConnectorConfiguration: LocalDatabaseConfiguration = (
            runnerConfiguration?.values?.['couchdb/database_dir']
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
                        runnerConfiguration.values[
                            'couchdb/database_dir'
                        ] as number | string
                        /*
                            eslint-enable
                            @typescript-eslint/no-unnecessary-type-assertion
                        */
                    )) +
                    '/'
            } :
            (runnerConfiguration ?? {}) as InPlaceRunner['configuration']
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
}
