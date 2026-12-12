// -*- coding: utf-8 -*-
/** @module indexParts/migration */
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
import type {File, Mapping, PlainObject} from 'clientnode'

import type {Document, FullDocument, Migrator} from '../type'

import {
    copy, isDirectory, NOOP, represent, UTILITY_SCOPE, walkDirectoryRecursively
} from 'clientnode'
import {readFile} from 'fs/promises'
import {basename, extname, resolve} from 'path'

import databaseHelper from '../databaseHelper'
import {log, mayStripRepresentation} from '../helper'

import type {LoadServiceContext} from './context'
// endregion
/**
 * Runs configured migrations and ensures all documents to satisfy current
 * constraints.
 * @param context - Values to act on.
 * @returns A promise resolving when finished.
 */
export const runAutoMigration = async (
    context: Pick<
        LoadServiceContext,
        'configuration' |
        'couchdb' |
        'idName' |
        'modelConfiguration' |
        'models' |
        'revisionName' |
        'services' |
        'typeName'
    >
): Promise<void> => {
    const {
        configuration,
        couchdb,
        idName,
        modelConfiguration,
        models,
        revisionName,
        services,
        typeName
    } = context

    if (configuration.couchdb.model.autoMigrationPath) {
        const migrators: Mapping<Migrator> = {}
        if (await isDirectory(resolve(
            configuration.couchdb.model.autoMigrationPath
        )))
            for (const file of await walkDirectoryRecursively(
                resolve(configuration.couchdb.model.autoMigrationPath),
                configuration.couchdb.debug ?
                    NOOP :
                    (file: File) =>
                        !['debug', 'deprecated'].includes(file.name)
            )) {
                const extension = extname(file.name)
                const name = basename(file.name, extension)

                if (extension === '.json') {
                    let documents: Array<Document>
                    try {
                        documents = ([] as Array<Document>).concat(
                            JSON.parse(await readFile(
                                file.path,
                                {
                                    encoding: configuration.core.encoding,
                                    flag: 'r'
                                }
                            )) as Document
                        )
                    } catch (error) {
                        throw new Error(
                            `Parsing document "${file.path}" to include ` +
                            'by automigration of has failed: ' +
                            represent(error),
                            {cause: error}
                        )
                    }

                    if (documents.length === 1) {
                        if (!documents[0][idName])
                            documents[0][idName] = name
                        if (!documents[0][revisionName])
                            documents[0][revisionName] = '0-upsert'
                    }

                    for (const document of documents) {
                        try {
                            await couchdb.connection.put(document)
                        } catch (error) {
                            if ((
                                error as {forbidden?: string}
                            ).forbidden?.startsWith('NoChange:')) {
                                void log.info(
                                    `Including document "${document[idName]}"`,
                                    'of type',
                                    `"${document[typeName] as string}" hasn't`,
                                    'changed existing document.'
                                )

                                continue
                            }

                            throw new Error(
                                `Migrating document ` +
                                `"${document[idName]}" of type ` +
                                `"${document[typeName] as string}" has ` +
                                `failed: ${represent(error)}`,
                                {cause: error}
                            )
                        }

                        void log.info(
                            `Including document "${document[idName]}" of`,
                            `type "${document[typeName] as string}" was`,
                            'successful.'
                        )
                    }
                } else if (['.js'].includes(extname(file.name)))
                    migrators[file.path] = (await import(
                        /* webpackIgnore: true */
                        file.path
                    )).default as Migrator
            }
        // region ensure all constraints to have a consistent initial state
        for (const retrievedDocument of (
            await couchdb.connection.allDocs<PlainObject>({
                // eslint-disable-next-line camelcase
                include_docs: true
            })
        ).rows)
            if (!(
                typeof retrievedDocument.id === 'string' &&
                retrievedDocument.id.startsWith(
                    configuration.couchdb.model.property.name.special
                        .designDocumentNamePrefix
                )
            )) {
                const document = retrievedDocument.doc as FullDocument
                let newDocument: FullDocument = copy(document)
                newDocument[
                    configuration.couchdb.model.property.name.special
                        .updateStrategy
                ] = 'migrate'

                for (const name of Object.keys(migrators).sort()) {
                    let result: Document | null
                    try {
                        result = migrators[name](
                            newDocument as Document,
                            {
                                ...UTILITY_SCOPE,

                                configuration,

                                databaseHelper,

                                idName,
                                typeName,

                                migrators,
                                models,
                                modelConfiguration,

                                selfFilePath: name,

                                services
                            }
                        )
                    } catch (error) {
                        throw new Error(
                            `Running migrater "${name}" in document ` +
                            mayStripRepresentation(
                                document,
                                configuration.couchdb
                                    .maximumRepresentationTryLength,
                                configuration.couchdb
                                    .maximumRepresentationLength
                            ) +
                            `" failed: ${represent(error)}`,
                            {cause: error}
                        )
                    }

                    if (result) {
                        newDocument = result as FullDocument

                        void log.info(
                            `Running migrater "${name}" for document`,
                            `"${newDocument[idName]}" (of type`,
                            `"${newDocument[typeName]}") was successful.`
                        )
                    }
                }
                /*
                    Auto migration can:

                    - Remove not specified old properties.
                    - Add properties whose are missing and a default value is
                      specified.
                    - Trim existing strings if newly specified.
                    - Remove property values if there values equals to an empty
                      instance and the "emptyEqualsNull" property is set.
                    - Migrate types if old type "_oldType" is mentioned and
                      given data matches newly specified schema (you can also
                      provide a list of old types).
                    - Renames property names if "oldName" is provided in
                      property specification (you can also provide a list of
                      old names).
                */
                const result = couchdb.validateDocument(
                    newDocument,
                    {checkPublicModelType: true, oldDocument: document}
                )
                if (result !== true)
                    if (Object.prototype.hasOwnProperty.call(
                        result, 'forbidden'
                    )) {
                        /*
                            NOTE: The database would reject the document
                            anyway, so it is left untouched.
                        */
                        void log.warn(
                            `Document "` +
                            mayStripRepresentation(
                                document,
                                configuration.couchdb
                                    .maximumRepresentationTryLength,
                                configuration.couchdb
                                    .maximumRepresentationLength
                            ) +
                            `" doesn't satisfy its schema (and can not be`,
                            `migrated automatically): ${represent(result)}`
                        )

                        continue
                    } else
                        throw result
                try {
                    await couchdb.connection.put(newDocument)
                } catch (error) {
                    throw new Error(
                        `Replacing auto migrated document ` +
                        `"${newDocument[idName]}" has failed: ` +
                        represent(error),
                        {cause: error}
                    )
                }

                void log.info(
                    `Auto migrating document "${newDocument[idName]}" was`,
                    'successful.'
                )
            }
        // endregion
    }
}
