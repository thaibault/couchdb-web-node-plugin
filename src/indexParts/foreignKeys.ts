// -*- coding: utf-8 -*-
/** @module indexParts/foreignKeys */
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

import type {Model, StaticForeignKeys} from '../type'

import {evaluateSelectorUntilLastObject, isObject, represent} from 'clientnode'

import {log} from '../helper'

import type {LoadServiceContext} from './context'
// endregion
/**
 * Determines static foreign keys and provides the "removeDanglingForeignKeys"
 * service.
 * @param context - Values to act on.
 */
export const addDanglingForeignKeysRemoval = (
    context: Pick<
        LoadServiceContext,
        'configuration' | 'couchdb' | 'idName' | 'typeName'
    >
): void => {
    const {configuration, couchdb, idName, typeName} = context

    couchdb.foreignKeys = {
        static: {},
        runtime: {}
    }
    /**
     * Determines recursively all foreign key properties of given model with
     * their target model names and property paths.
     * @param model - Model to analyze.
     * @param path - Property path leading to given (nested) model.
     * @returns List of foreign key selectors.
     */
    const determineForeignKeySelectors = (
        model: Model, path: Array<string> = []
    ): StaticForeignKeys => {
        let result: StaticForeignKeys = []
        for (const [name, property] of Object.entries(model))
            if (typeof property.type === 'string') {
                if (Object.prototype.hasOwnProperty.call(
                    configuration.couchdb.model.entities, property.type
                ))
                    result = result.concat(determineForeignKeySelectors(
                        configuration.couchdb.model.entities[property.type],
                        path.concat(name)
                    ))
                else if ((property.type as string).startsWith('foreignKey:')) {
                    let foreignModelName = (property.type as string)
                        .substring('foreignKey:'.length)
                    if (foreignModelName.endsWith('[]'))
                        foreignModelName = foreignModelName.substring(
                            0, foreignModelName.length - 2
                        )

                    result.push({
                        targetModelName: foreignModelName,
                        propertySelector: path.concat(name)
                    })
                }
            } else if (isObject(property.type))
                result = result.concat(determineForeignKeySelectors(
                    property.type as Model, path.concat(name)
                ))

        return result
    }
    for (const [modelName, model] of Object.entries(
        configuration.couchdb.model.entities
    )) {
        const foreignKeySelectors = determineForeignKeySelectors(model)
        if (foreignKeySelectors.length > 0)
            couchdb.foreignKeys.static[modelName] = foreignKeySelectors
    }
    couchdb.removeDanglingForeignKeys = async () => {
        couchdb.foreignKeys.runtime = {}

        /**
         * Registers a runtime reference from given document to given target
         * document.
         * @param id - Id of the document holding the reference.
         * @param selector - Dot separated property path of the reference.
         * @param targetID - Id of the referenced document.
         */
        const addReference = (
            id: string, selector: string, targetID: string
        ) => {
            if (Array.isArray(couchdb.foreignKeys.runtime[id]))
                couchdb.foreignKeys.runtime[id].push({
                    propertySelector: selector.split('.'),
                    id: targetID
                })
            else
                couchdb.foreignKeys.runtime[id] = [{
                    propertySelector: selector.split('.'),
                    id: targetID
                }]
        }

        for (const [modelName, staticForeignKeys] of Object.entries(
            couchdb.foreignKeys.static
        )) {
            const selectors = staticForeignKeys.map(
                ({propertySelector}) => propertySelector.join('.')
            )
            const query = {
                selector: {$and: [
                    {[typeName]: modelName},
                    {$or: selectors.map((selector) =>
                        ({[selector]: {$exists: true}})
                    )}
                ]},
                fields: ([idName] as Array<string>).concat(selectors)
            }
            for (const document of (
                await couchdb.connection.find(query)
            ).docs as Array<Mapping<Array<string> | string>>)
                for (const selector of selectors) {
                    const [object, lastKey] =
                        evaluateSelectorUntilLastObject<Mapping<unknown>>(
                            selector, document
                        )
                    const key = lastKey as unknown as string
                    const value = object[key] as string

                    if (!value)
                        continue

                    if (Array.isArray(value))
                        for (const id of value as Array<string>)
                            if ((await couchdb.connection.find(
                                {selector: {[idName as string]: id}}
                            )).docs.length === 0) {
                                void log.info(
                                    'Found dangling document reference',
                                    `(${id}) in document`,
                                    `${represent(document)} of type`,
                                    `"${modelName}" in array of property`,
                                    `"${selector}". Removing the reference.`
                                )

                                object[key] = value
                                    .filter((givenID) => givenID !== id)
                                await couchdb.connection.put(document)
                            } else
                                addReference(
                                    id, selector, document[idName] as string
                                )
                    else if ((await couchdb.connection.find(
                        {selector: {[idName as string]: value}}
                    )).docs.length === 0) {
                        void log.info(
                            'Found dangling document reference',
                            `(${value}) in document`,
                            `${represent(document)} of type`,
                            `"${modelName}" in property "${selector}".`,
                            'Removing the reference.'
                        )

                        object[key] = null
                        await couchdb.connection.put(document)
                    } else
                        addReference(
                            value, selector, document[idName] as string
                        )
                }
        }
    }
}
