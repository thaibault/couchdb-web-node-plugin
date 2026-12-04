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

import type {MaterializedViewDocument} from '../type'

import {evaluate, represent} from 'clientnode'

import {log} from '../helper'

import type {LoadServiceContext} from './context'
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
