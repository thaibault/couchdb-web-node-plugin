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

import type {
    ChangesResponseChange,
    CouchDB,
    Model,
    StaticForeignKeys
} from '../type'

import {
    evaluateSelector, evaluateSelectorUntilLastObject, isObject, represent
} from 'clientnode'

import {log} from '../helper'

import type {LoadServiceContext, PostLoadServiceContext} from './context'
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
         * Checks whether a document with given id exists.
         * @param id - Document id to check.
         * @returns A promise resolving to a boolean.
         */
        const documentExists = async (id: string): Promise<boolean> =>
            (await couchdb.connection.find(
                {fields: [idName], selector: {[idName as string]: id}}
            )).docs.length > 0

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
            ).docs as Array<Mapping<unknown>>) {
                const id = document[idName] as string
                // Maps property selectors to their dangling references.
                const danglingReferences = new Map<string, Set<string>>()

                for (const selector of selectors) {
                    const value: unknown = evaluateSelector(selector, document)

                    if (!value)
                        continue

                    for (const targetID of (
                        Array.isArray(value) ? value : [value]
                    ) as Array<string>)
                        if (await documentExists(targetID))
                            addReference(targetID, selector, id)
                        else {
                            void log.info(
                                'Found dangling document reference',
                                `(${targetID}) in document`,
                                `${represent(document)} of type`,
                                `"${modelName}" in property "${selector}".`,
                                'Removing the reference.'
                            )

                            if (!danglingReferences.has(selector))
                                danglingReferences.set(selector, new Set())
                            ;(danglingReferences.get(selector) as Set<string>)
                                .add(targetID)
                        }
                }

                if (danglingReferences.size > 0)
                    await removeReferences(couchdb, id, danglingReferences)
            }
        }
    }
}
/**
 * Removes given references from the stored (complete) version of given
 * document. Lists of references are filtered, single references are set to
 * "null". Failures are logged since dangling references are not critical.
 * @param couchdb - Database service to use.
 * @param id - Id of the document holding the references.
 * @param references - Mapping from dot separated property paths to the
 * referenced ids to remove.
 */
export const removeReferences = async (
    couchdb: Pick<CouchDB, 'connection'>,
    id: string,
    references: Map<string, Set<string>>
): Promise<void> => {
    try {
        const document =
            await couchdb.connection.get(id) as unknown as Mapping<unknown>

        for (const [selector, ids] of references) {
            const [object, lastKey] =
                evaluateSelectorUntilLastObject<Mapping<unknown>>(
                    selector, document
                )
            const key = lastKey as unknown as string
            const value = object[key]

            if (Array.isArray(value))
                object[key] =
                    value.filter((givenID) => !ids.has(givenID as string))
            else if (ids.has(value as string))
                object[key] = null
        }

        await couchdb.connection.put(document)
    } catch (error) {
        void log.warn(
            `Could not remove dangling foreign keys of document "${id}":`,
            error
        )
    }
}
/**
 * Creates the changes streams to update and remove foreign keys continuing
 * at the last processed sequences.
 * @param context - Values to act on.
 */
export const createForeignKeysChangesStreams = (
    context: Pick<
        PostLoadServiceContext,
        'configuration' | 'couchdb' | 'specialNames'
    >
): void => {
    const {configuration, couchdb, specialNames} = context

    if (Object.keys(couchdb.foreignKeys.static).length > 0) {
        const updateForeignKeysChangesConfiguration =
            configuration.updateForeignKeysChangesStream
        if (
            couchdb.lastUpdateForeignKeysChangesSequenceIdentifier !==
                undefined
        )
            updateForeignKeysChangesConfiguration.since =
                couchdb.lastUpdateForeignKeysChangesSequenceIdentifier
        updateForeignKeysChangesConfiguration.selector = {
            $or: Object
                .keys(couchdb.foreignKeys.static)
                .map((name) => (
                    {[specialNames.type]: name}
                ))
        }
        void log.info(
            'Initialize changes stream to update foreign keys since',
            `"${String(updateForeignKeysChangesConfiguration.since)}"`,
            'with selector "' +
            represent(updateForeignKeysChangesConfiguration.selector) +
            '".'
        )
        couchdb.updateForeignKeysChangesStream =
            couchdb.connection.changes(
                updateForeignKeysChangesConfiguration
            )

        const removeDanglingForeignKeysChangesConfiguration =
            configuration.removeDanglingForeignKeysChangesStream
        if (
            couchdb
                .lastRemoveDanglingForeignKeysChangesSequenceIdentifier !==
                undefined
        )
            removeDanglingForeignKeysChangesConfiguration.since =
                couchdb
                    .lastRemoveDanglingForeignKeysChangesSequenceIdentifier
        removeDanglingForeignKeysChangesConfiguration.selector = {
            $or: Array.from(new Set(Object
                .values(couchdb.foreignKeys.static)
                .flatMap((staticForeignKeys) =>
                    staticForeignKeys.map(({targetModelName}) =>
                        targetModelName
                    )
                )
            )).map((targetModelName) =>
                ({[specialNames.type]: targetModelName})
            )
        }
        void log.info(
            'Initialize changes stream to remove dangling foreign keys',
            'since "' +
            String(removeDanglingForeignKeysChangesConfiguration.since) +
            '" with selector "' +
            represent(
                removeDanglingForeignKeysChangesConfiguration.selector
            ) +
            '".'
        )
        couchdb.removeDanglingForeignKeysChangesStream =
            couchdb.connection.changes(
                removeDanglingForeignKeysChangesConfiguration
            )
    }
}
/**
 * Updates runtime foreign keys on changes of referencing documents.
 * @param context - Values to act on.
 */
export const attachForeignKeysUpdater = (
    context: Pick<
        PostLoadServiceContext,
        'couchdb' | 'resetNumberOfErrors' | 'specialNames'
    >
): void => {
    const {couchdb, resetNumberOfErrors, specialNames} = context

    void couchdb.updateForeignKeysChangesStream?.on(
        'change',
        async (change: ChangesResponseChange) => {
            resetNumberOfErrors()

            /*
                We clear all references to this document since we build
                them up again afterward.
            */
            for (const [documentID, runtimeForeignKeys] of Object.entries(
                couchdb.foreignKeys.runtime
            ))
                couchdb.foreignKeys.runtime[documentID] =
                    runtimeForeignKeys.filter(({id}) => id !== change.id)

            if (!change.deleted) {
                let documents = (await couchdb.connection.find({
                    selector: {[specialNames.id]: change.id},
                    fields: [specialNames.type]
                })).docs

                if (documents.length === 0)
                    void log.warn(
                        `Could not find document with id "${change.id}"`,
                        'remembered as foreign key source.'
                    )
                else {
                    const document = documents[0]

                    const selectors: Array<Array<string>> =
                        couchdb.foreignKeys.static[document[
                            specialNames.type
                        ] as string].map(({propertySelector}) =>
                            propertySelector
                        )

                    documents = (await couchdb.connection.find({
                        selector: {[specialNames.id]: change.id},
                        fields: selectors.map((selector) =>
                            selector.join('.')
                        )
                    })).docs

                    if (documents.length === 0)
                        void log.warn(
                            'Could not find document with id',
                            `"${change.id}" remembered as foreign`,
                            'key source.'
                        )
                    else {
                        const document = documents[0]

                        for (const selector of selectors) {
                            const documentIDs =
                                ([] as Array<string>).concat(
                                    evaluateSelector(selector, document)
                                )

                            for (const documentID of documentIDs)
                                if (documentID) {
                                    if (!Object.prototype.hasOwnProperty
                                        .call(
                                            couchdb.foreignKeys.runtime,
                                            documentID
                                        )
                                    )
                                        couchdb.foreignKeys
                                            .runtime[documentID] = []

                                    couchdb.foreignKeys.runtime[documentID]
                                        .push({
                                            propertySelector: selector,
                                            id: change.id
                                        })
                                }
                        }
                    }
                }
            }

            couchdb.lastUpdateForeignKeysChangesSequenceIdentifier =
                change.seq
        }
    )
}
/**
 * Removes references to deleted documents.
 * @param context - Values to act on.
 */
export const attachDanglingForeignKeysRemover = (
    context: Pick<
        PostLoadServiceContext,
        'couchdb' | 'resetNumberOfErrors'
    >
): void => {
    const {couchdb, resetNumberOfErrors} = context

    void couchdb.removeDanglingForeignKeysChangesStream?.on(
        'change',
        async (change: ChangesResponseChange) => {
            resetNumberOfErrors()

            if (
                change.deleted &&
                Object.prototype.hasOwnProperty.call(
                    couchdb.foreignKeys.runtime, change.id
                )
            ) {
                // Groups references by their holding document.
                const referencesByDocument =
                    new Map<string, Map<string, Set<string>>>()
                for (const {propertySelector, id} of
                    couchdb.foreignKeys.runtime[change.id]
                ) {
                    const selector = propertySelector.join('.')

                    void log.info(
                        'Found dangling document reference',
                        `(${change.id}) in document "${id}" in property`,
                        `"${selector}". Removing the reference.`
                    )

                    if (!referencesByDocument.has(id))
                        referencesByDocument.set(id, new Map())
                    ;(
                        referencesByDocument.get(id) as
                            Map<string, Set<string>>
                    ).set(selector, new Set([change.id]))
                }

                for (const [id, references] of referencesByDocument)
                    await removeReferences(couchdb, id, references)

                delete couchdb.foreignKeys.runtime[change.id]
            }

            couchdb
                .lastRemoveDanglingForeignKeysChangesSequenceIdentifier =
                    change.seq
        }
    )
}
