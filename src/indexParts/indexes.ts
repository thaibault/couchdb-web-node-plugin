// -*- coding: utf-8 -*-
/** @module indexParts/indexes */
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

import type {Index} from '../type'

import {represent} from 'clientnode'

import {
    determineGenericIndexablePropertyNames, log, removeDeprecatedIndexes
} from '../helper'

import type {LoadServiceContext} from './context'
// endregion
/**
 * Creates needed and removes unneeded generic indexes.
 * @param context - Values to act on.
 * @returns A promise resolving when finished.
 */
export const updateGenericIndexes = async (
    context: Pick<
        LoadServiceContext,
        'configuration' | 'couchdb' | 'models' | 'typeName'
    >
): Promise<void> => {
    const {configuration, couchdb, models, typeName} = context

    await removeDeprecatedIndexes(
        couchdb.connection, models, configuration.couchdb.model
    )

    const genericIndexes: Array<Index> = (
        await couchdb.connection.getIndexes()
    ).indexes
        .filter((index) => index.name.endsWith('-GenericIndex'))

    if (
        configuration.couchdb.createGenericFlatIndex &&
        (
            configuration.couchdb.model.autoMigrationPath ||
            genericIndexes.length === 0
        )
    )
        // region create type & type + indexable property indexes
        for (const [modelName, model] of Object.entries(models))
            if ((new RegExp(
                configuration.couchdb.model.property.name.typePattern.public
            )).test(modelName)) {
                await couchdb.connection.createIndex({index: {
                    ddoc: `${modelName}-GenericIndex`,
                    fields: [typeName],
                    name: `${modelName}-GenericIndex`
                }})

                for (
                    const propertyName of
                    determineGenericIndexablePropertyNames(
                        configuration.couchdb.model, model
                    )
                ) {
                    const name = `${modelName}-${propertyName}-GenericIndex`
                    let found = false

                    for (const index of genericIndexes)
                        if (index.name === name) {
                            found = true

                            break
                        }

                    if (!found)
                        await couchdb.connection.createIndex({
                            index: {
                                ddoc: name,
                                fields: [typeName, propertyName],
                                name
                            }
                        })
                }
            }
        // endregion
}
/**
 * Compacts the database initially if configured.
 * @param context - Values to act on.
 * @returns A promise resolving when finished.
 */
export const compactDatabase = async (
    context: Pick<LoadServiceContext, 'configuration' | 'couchdb'>
): Promise<void> => {
    const {configuration, couchdb} = context

    if (configuration.couchdb.model.triggerInitialCompaction)
        try {
            await couchdb.connection.compact()
        } catch (error) {
            void log.warn(
                `Initial database compaction has failed: ${represent(error)}`
            )
        }
}
