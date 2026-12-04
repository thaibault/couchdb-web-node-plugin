// -*- coding: utf-8 -*-
/** @module indexParts/materializedViews */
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
import type {ChangesResponseChange, MaterializedViewDocument} from '../type'

import {evaluate, Lock, represent} from 'clientnode'

import {log} from '../helper'

import type {LoadServiceContext, PostLoadServiceContext} from './context'
// endregion
/**
 * Provides the "reinitializeMaterializedViews" service to create or
 * reinitialize all configured materialized views.
 * @param context - Values to act on.
 */
export const addMaterializedViewsReinitialization = (
    context: Pick<
        LoadServiceContext,
        'configuration' | 'couchdb' | 'specialNames'
    >
): void => {
    const {configuration, couchdb, specialNames} = context

    couchdb.reinitializeMaterializedViews = async () => {
        for (const [id, viewConfiguration] of Object.entries(
            configuration.couchdb.materializedViews
        )) {
            const viewDocument: Partial<MaterializedViewDocument> = {
                [specialNames.type]: id,
                [specialNames.id]: id
            }
            for (const [name, viewDataConfiguration] of Object.entries(
                viewConfiguration
            )) {
                const rawData =
                    await couchdb.connection.find(viewDataConfiguration.query)

                if (viewDataConfiguration.initialMapperExpression) {
                    const result = evaluate(
                        viewDataConfiguration.initialMapperExpression,
                        {scope: {data: rawData.docs}}
                    )

                    if (result.error)
                        void log.warn(
                            'Could not execute initial expression "' +
                            viewDataConfiguration.initialMapperExpression +
                            `" for property "${name}" in view document`,
                            `"${id}":`,
                            result.error
                        )
                    else
                        viewDocument[name] = result.result
                } else
                    viewDocument[name] = rawData.docs
            }

            void log.info(`Initialize view ${id}:`, represent(viewDocument))
            await couchdb.connection.put(viewDocument)
        }
    }
}
/**
 * Creates the changes stream to update materialized views continuing at
 * the last processed sequence.
 * @param context - Values to act on.
 */
export const createMaterializedViewsChangesStream = (
    context: Pick<
        PostLoadServiceContext,
        'configuration' | 'couchdb' | 'specialNames'
    >
): void => {
    const {configuration, couchdb, specialNames} = context

    if (Object.keys(configuration.materializedViews).length) {
        const updateMaterializedViewsChangesConfiguration =
            configuration.updateMaterializedViewsChangesStream
        if (
            couchdb
                .lastUpdateMaterializedViewsChangesSequenceIdentifier !==
            undefined
        )
            updateMaterializedViewsChangesConfiguration.since =
                couchdb
                    .lastUpdateMaterializedViewsChangesSequenceIdentifier

        const updateMaterializedViewsChangesConfigurationSelector =
            {$and: [] as Array<PouchDB.Find.Selector>}
        for (const [id, viewConfiguration] of Object.entries(
            configuration.materializedViews
        )) {
            const orOperands: Array<PouchDB.Find.Selector> = []
            updateMaterializedViewsChangesConfigurationSelector.$and.push(
                {[specialNames.id]: {$ne: id}},
                {$or: orOperands}
            )
            for (const viewDataConfiguration of Object.values(
                viewConfiguration
            ))
                orOperands.push(viewDataConfiguration.query.selector)
        }
        updateMaterializedViewsChangesConfiguration.selector =
            updateMaterializedViewsChangesConfigurationSelector

        void log.info(
            'Initialize changes stream for views since "' +
            String(updateMaterializedViewsChangesConfiguration.since) +
            '".'
        )

        couchdb.updateMaterializedViewsChangesStream =
            couchdb.connection.changes(
                updateMaterializedViewsChangesConfiguration
            )
    }
}
/**
 * Updates materialized views on changes of their underlying documents.
 * @param context - Values to act on.
 */
export const attachMaterializedViewsUpdater = (
    context: Pick<
        PostLoadServiceContext,
        'configuration' | 'couchdb' | 'resetNumberOfErrors' | 'specialNames'
    >
): void => {
    const {configuration, couchdb, resetNumberOfErrors, specialNames} = context

    const updateMaterializedViewsLock = new Lock()
    void couchdb.updateMaterializedViewsChangesStream?.on(
        'change',
        async (change: ChangesResponseChange) => {
            resetNumberOfErrors()

            for (const [id, viewConfiguration] of Object.entries(
                configuration.materializedViews
            )) {
                const viewDocument: Partial<MaterializedViewDocument> = {
                    [specialNames.id]: id
                }
                try {
                    await updateMaterializedViewsLock.acquire(id)
                    let hasChanges = false

                    for (const [
                        name, viewDataConfiguration
                    ] of Object.entries(viewConfiguration))
                        if (viewDataConfiguration.updateExpression) {
                            const result = evaluate(
                                viewDataConfiguration.updateExpression,
                                {scope: {
                                    deleted: false,
                                    ...change,
                                    document: change.doc
                                }}
                            )

                            if (result.error)
                                void log.warn(
                                    'Could not execute update',
                                    'expression "' +
                                    viewDataConfiguration
                                        .updateExpression +
                                    `" for property "${name}" in view`,
                                    `document "${id}":`,
                                    result.error
                                )
                            else if (result.result !== undefined) {
                                hasChanges = true
                                viewDocument[name] = result.result
                            }
                        }

                    if (hasChanges)
                        await couchdb.connection.put(viewDocument)
                } catch (error) {
                    void log.warn('Updating view failed:', error)
                } finally {
                    void updateMaterializedViewsLock.release(id)
                }
            }

            couchdb.lastUpdateMaterializedViewsChangesSequenceIdentifier =
                change.seq
        }
    )
}
