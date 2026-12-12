// -*- coding: utf-8 -*-
/** @module databaseHelperParts/document/attachments */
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
import type {FirstParameter, Mapping} from 'clientnode'

import type {
    Attachment,
    FileDefinition,
    FullAttachment,
    StubAttachment,
    UpdateStrategy
} from '../../type'

import type {DocumentContext} from '../context'
import {throwError} from '../environment'
import {fileNameMatchesModelType, isSameAttachment} from '../generic'
// endregion
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
/**
 * Migrates the currently checked document's attachments from its old version
 * and checks them against their specified types, numbers, names, content
 * types and sizes.
 * @param context - Document context of the currently checked document.
 * @param givenChangedPath - Path of the document's first change so far.
 * @returns Path of the document's first change including attachment changes.
 */
export const checkAttachments = <
    ObjectType extends object = object,
    AttachmentType extends Attachment = Attachment,
    AdditionalDefinition extends object = Mapping<unknown>,
    AdditionalPropertiesType = unknown
>(
        context: DocumentContext<
            ObjectType,
            AttachmentType,
            AdditionalDefinition,
            AdditionalPropertiesType
        >,
        givenChangedPath: Array<string>
    ): Array<string> => {
    type Attachments = Mapping<AttachmentType | null>

    const {
        model,
        newDocument: localNewDocument,
        oldDocument: localOldDocument,
        parentNames,
        pathDescription
    } = context
    const specialNames = context.modelConfiguration.property.name.special
    const updateStrategy = context.getUpdateStrategy()

    let changedPath = givenChangedPath

    if (Object.prototype.hasOwnProperty.call(
        localNewDocument, specialNames.attachment
    )) {
        const attachmentModel =
            model[specialNames.attachment] as Mapping<
                FileDefinition<AttachmentType, AdditionalDefinition
            >>
        /**
         * Determines the update strategy of given file: the specific one of
         * its attachment type or the document's one.
         * @param fileName - Name of the file.
         * @returns Determined update strategy.
         */
        const determineFileUpdateStrategy = (
            fileName: string
        ): UpdateStrategy => {
            for (const [type, specification] of Object.entries(
                attachmentModel
            ))
                if (fileNameMatchesModelType(type, fileName, specification))
                    return specification.updateStrategy || updateStrategy

            return updateStrategy
        }

        const newAttachments =
            localNewDocument[specialNames.attachment] as Attachments

        if (
            typeof newAttachments !== 'object' ||
            Object.getPrototypeOf(newAttachments) !== Object.prototype
        )
            throwError(
                'AttachmentType: given attachment has invalid type' +
                `${pathDescription}.`
            )

        // region migrate old attachments
        // NOTE: Explicitly removed attachments are not stored anymore.
        const removedFileNames = new Set<string>()
        for (const [fileName, newAttachment] of Object.entries(
            newAttachments
        ))
            if (
                newAttachment === null ||
                (newAttachment as unknown as FullAttachment).data === null
            )
                removedFileNames.add(fileName)

        let oldAttachments: Attachments | null = null
        if (
            localOldDocument &&
            Object.prototype.hasOwnProperty.call(
                localOldDocument, specialNames.attachment
            )
        ) {
            oldAttachments = localOldDocument[specialNames.attachment] as
                Attachments | null
            if (
                oldAttachments !== null &&
                typeof oldAttachments === 'object'
            )
                for (const [fileName, oldAttachment] of Object.entries(
                    oldAttachments
                ))
                    if (
                        oldAttachment &&
                        Object.prototype.hasOwnProperty.call(
                            newAttachments, fileName
                        )
                    ) {
                        const newAttachment = newAttachments[fileName]

                        if (
                            newAttachment === null ||
                            (newAttachment as FullAttachment).data ===
                                null ||
                            isSameAttachment(newAttachment, oldAttachment)
                        ) {
                            if (
                                newAttachment === null ||
                                (
                                    newAttachment as FullAttachment
                                ).data === null
                            )
                                changedPath = parentNames.concat(
                                    specialNames.attachment,
                                    fileName,
                                    'attachment removed'
                                )

                            if (
                                determineFileUpdateStrategy(fileName) ===
                                    'incremental'
                            )
                                delete newAttachments[fileName]
                        } else
                            changedPath = parentNames.concat(
                                specialNames.attachment,
                                fileName,
                                'attachment updated'
                            )
                    } else if (
                        determineFileUpdateStrategy(fileName) === 'fillUp'
                    )
                        newAttachments[fileName] = oldAttachment
                    else if (
                        determineFileUpdateStrategy(fileName) === 'replace'
                    )
                        changedPath = parentNames.concat(
                            specialNames.attachment,
                            fileName,
                            'attachment removed'
                        )
        }

        // NOTE: "null" or no data marks a removed file.
        for (const [fileName, newAttachment] of Object.entries(
            newAttachments
        ))
            if (
                !newAttachment ||
                (newAttachment as unknown as FullAttachment).data === null
            )
                delete newAttachments[fileName]
            else if (!(
                oldAttachments?.[fileName] &&
                Object.prototype.hasOwnProperty.call(
                    oldAttachments, fileName
                ) &&
                isSameAttachment(newAttachment, oldAttachments[fileName])
            ))
                changedPath = parentNames.concat(
                    specialNames.attachment,
                    fileName,
                    'attachment updated'
                )
        // endregion
        if (Object.keys(newAttachments).length === 0)
            delete localNewDocument[specialNames.attachment]
        /*
            NOTE: Incrementally updated attachments are validated together
            with all attachments of previous versions which are not removed.
            Attachments with the same name are seen as one (the newest).
        */
        const attachments: Attachments = {...newAttachments}
        if (oldAttachments !== null && typeof oldAttachments === 'object')
            for (const [fileName, oldAttachment] of Object.entries(
                oldAttachments
            ))
                if (
                    oldAttachment &&
                    !Object.prototype.hasOwnProperty.call(
                        attachments, fileName
                    ) &&
                    !removedFileNames.has(fileName) &&
                    determineFileUpdateStrategy(fileName) === 'incremental'
                )
                    attachments[fileName] = oldAttachment

        const attachmentToTypeMapping: Mapping<Array<string>> = {}
        for (const type of Object.keys(attachmentModel))
            attachmentToTypeMapping[type] = []

        for (const name of Object.keys(attachments)) {
            let matched = false

            for (const [type, specification] of Object.entries(
                attachmentModel
            ))
                if (fileNameMatchesModelType(type, name, specification)) {
                    attachmentToTypeMapping[type].push(name)

                    matched = true

                    break
                }

            if (!matched)
                throwError(
                    'AttachmentTypeMatch: None of the specified ' +
                    'attachment types ("' +
                    Object.keys(attachmentModel).join('", "') +
                    `") matches given one ("${name}")${pathDescription}.`
                )
        }

        let sumOfAggregatedSizes = 0
        for (const type of Object.keys(attachmentToTypeMapping)) {
            const specification: FileDefinition<
                AttachmentType, AdditionalDefinition
            > = attachmentModel[type]

            if (!Object.prototype.hasOwnProperty.call(
                attachmentToTypeMapping, type
            ))
                continue

            const numberOfAttachments =
                attachmentToTypeMapping[type].length
            if (
                typeof specification.maximumNumber === 'number' &&
                numberOfAttachments > specification.maximumNumber
            )
                throwError(
                    'AttachmentMaximum: given number of attachments ' +
                    `(${String(numberOfAttachments)}) doesn't satisfy ` +
                    'specified maximum of ' +
                    `${String(specification.maximumNumber)} from type ` +
                    `"${type}"${pathDescription}.`
                )

            if (
                !(
                    specification.nullable && numberOfAttachments === 0
                ) &&
                typeof specification.minimumNumber === 'number' &&
                numberOfAttachments < specification.minimumNumber
            )
                throwError(
                    'AttachmentMinimum: given number of attachments ' +
                    `(${String(numberOfAttachments)}) doesn't satisfy ` +
                    'specified minimum of ' +
                    `${String(specification.minimumNumber)} from type ` +
                    `"${type}"${pathDescription}.`
                )

            let aggregatedSize = 0
            for (const fileName of attachmentToTypeMapping[type]) {
                if (specification.fileName?.pattern) {
                    const patterns = (
                        [] as Array<RegExp | string>
                    ).concat(specification.fileName.pattern)
                    let matched = false
                    for (const pattern of patterns)
                        if (new RegExp(pattern).test(fileName)) {
                            matched = true
                            break
                        }
                    if (!matched)
                        throwError(
                            'AttachmentName: given attachment name ' +
                            `"${fileName}" doesn't satisfy one of ` +
                            'specified regular expression patterns ' +
                            `"${patterns.join('", "')}" from type ` +
                            `"${type}"${pathDescription}.`
                        )
                }

                if (specification.fileName?.invertedPattern)
                    for (const pattern of (
                        [] as Array<RegExp | string>
                    ).concat(specification.fileName.invertedPattern))
                        if (new RegExp(pattern).test(fileName))
                            throwError(
                                'InvertedAttachmentName: given ' +
                                `attachment name "${fileName}" does ` +
                                `satisfy specified regular ` +
                                `expression pattern "` +
                                `${pattern.toString()}" from type ` +
                                `"${type}"${pathDescription}.`
                            )

                if (attachments[fileName]?.content_type) {
                    if (specification.contentTypePattern) {
                        const patterns = (
                            [] as Array<RegExp | string>
                        ).concat(specification.contentTypePattern)
                        let matched = false
                        for (const pattern of patterns)
                            if (new RegExp(pattern).test(
                                attachments[fileName].content_type
                            )) {
                                matched = true
                                break
                            }
                        if (!matched)
                            throwError(
                                'AttachmentContentType: given ' +
                                'attachment content type "' +
                                attachments[fileName].content_type +
                                `" doesn't satisfy specified regular` +
                                ' expression pattern ' +
                                `"${patterns.join('", "')}" from type ` +
                                `"${type}"${pathDescription}.`
                            )
                    }

                    const invertedPatterns =
                        specification.invertedContentTypePattern

                    if (invertedPatterns)
                        for (const pattern of (
                            [] as Array<RegExp | string>
                        ).concat(invertedPatterns))
                            if (new RegExp(pattern).test(
                                attachments[fileName].content_type
                            ))
                                throwError(
                                    'InvertedAttachmentContentType: ' +
                                    'given attachment content type "' +
                                    attachments[fileName].content_type +
                                    '" does satisfy specified regular ' +
                                    'expression pattern ' +
                                    `"${pattern.toString()}" from type ` +
                                    `"${type}"${pathDescription}.`
                                )
                }

                let length = 0
                if (
                    attachments[fileName] &&
                    'length' in attachments[fileName]
                )
                    length = (
                        attachments[fileName] as StubAttachment
                    ).length
                else if (
                    attachments[fileName] &&
                    'data' in attachments[fileName]
                )
                    if (
                        typeof Buffer !== 'undefined' &&
                        'byteLength' in Buffer
                    )
                        length = Buffer.byteLength(
                            (attachments[fileName] as
                                FullAttachment
                            ).data as FirstParameter<
                                typeof Buffer['byteLength']
                            >,
                            'base64'
                        )
                    else
                        length = ((
                            attachments[fileName] as FullAttachment
                        ).data as Buffer).length

                if (
                    typeof specification.minimumSize === 'number' &&
                    specification.minimumSize > length
                )
                    throwError(
                        'AttachmentMinimumSize: given attachment ' +
                        `size ${String(length)} byte doesn't satisfy ` +
                        'specified minimum of ' +
                        `${String(specification.minimumSize)} byte` +
                        `${pathDescription}.`
                    )
                else if (
                    typeof specification.maximumSize === 'number' &&
                    specification.maximumSize < length
                )
                    throwError(
                        'AttachmentMaximumSize: given attachment ' +
                        `size ${String(length)} byte doesn't satisfy ` +
                        'specified maximum of ' +
                        `${String(specification.maximumSize)} byte` +
                        `${pathDescription}.`
                    )

                aggregatedSize += length
            }

            if (
                typeof specification.minimumAggregatedSize === 'number' &&
                specification.minimumAggregatedSize > aggregatedSize
            )
                throwError(
                    'AttachmentAggregatedMinimumSize: given ' +
                    'aggregated size of attachments from type ' +
                    `"${type}" ${String(aggregatedSize)} byte doesn't ` +
                    'satisfy specified minimum of ' +
                    `${String(specification.minimumAggregatedSize)} byte` +
                    `${pathDescription}.`
                )
            else if (
                typeof specification.maximumAggregatedSize === 'number' &&
                specification.maximumAggregatedSize < aggregatedSize
            )
                throwError(
                    'AttachmentAggregatedMaximumSize: given ' +
                    `aggregated size of attachments from type "${type}" ` +
                    `${String(aggregatedSize)} byte doesn't satisfy ` +
                    `specified maximum of ` +
                    `${String(specification.maximumAggregatedSize)} byte` +
                    `${pathDescription}.`
                )

            sumOfAggregatedSizes += aggregatedSize
        }

        if (
            (model[specialNames.minimumAggregatedSize] ?? 0) >
                sumOfAggregatedSizes
        )
            throwError(
                'AggregatedMinimumSize: given aggregated size ' +
                `${String(sumOfAggregatedSizes)} byte doesn't satisfy ` +
                'specified minimum of ' +
                `${String(model[specialNames.minimumAggregatedSize])} ` +
                `byte${pathDescription}.`
            )
        else if (
            (model[specialNames.maximumAggregatedSize] ?? Infinity) <
                sumOfAggregatedSizes
        )
            throwError(
                'AggregatedMaximumSize: given aggregated size ' +
                `${String(sumOfAggregatedSizes)} byte doesn't satisfy ` +
                'specified maximum of ' +
                `${String(model[specialNames.maximumAggregatedSize])} ` +
                `byte${pathDescription}.`
            )
    }

    return changedPath
}
