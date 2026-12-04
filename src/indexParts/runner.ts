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

import type {InPlaceRunner, BinaryRunner} from '../type'

import {isFile} from 'clientnode'
import {resolve} from 'path'

import {log} from '../helper'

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
