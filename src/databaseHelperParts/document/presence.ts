// -*- coding: utf-8 -*-
/** @module databaseHelperParts/document/presence */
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
import type {Mapping, ValueOf} from 'clientnode'

import type {
    Attachment,
    FileDefinition,
    FullAttachment,
    PropertyDefinition,
    StubAttachment
} from '../../type'

import type {DocumentContext} from '../context'
import {throwError} from '../environment'
import {fileNameMatchesModelType} from '../generic'
// endregion
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
/**
 * Runs the property (and attachment) create and update hooks of all specified
 * (and additional) properties of the currently checked document and ensures
 * needed data is present, filling up or defaulting missing values.
 * @param context - Document context of the currently checked document.
 * @param givenChangedPath - Path of the document's first change so far.
 * @returns Path of the document's first change including added defaults and
 * removed properties.
 */
export const checkPresence = <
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
        additionalPropertyDefinition,
        isDefinedPropertyValue,
        model,
        newDocument: localNewDocument,
        oldDocument: localOldDocument,
        parentNames,
        pathDescription,
        runCreatePropertyHook,
        runUpdatePropertyHook,
        specifiedPropertyNames
    } = context
    const specialNames = context.modelConfiguration.property.name.special
    const typeName = specialNames.type
    const documentUpdateStrategy = context.getUpdateStrategy()

    let changedPath = givenChangedPath

    const additionalPropertyNames = additionalPropertyDefinition ?
        (Object.keys(localNewDocument) as Array<keyof ObjectType>).filter(
            (name: keyof ObjectType): boolean =>
                !specifiedPropertyNames.includes(name)
        ) :
        [] as Array<keyof ObjectType>
    for (const name of specifiedPropertyNames.concat(
        additionalPropertyNames
    ))
        // region run hooks and check for presence of needed data
        if (specialNames.attachment === name)
            // region attachment
            for (const [type, property] of Object.entries(
                model[specialNames.attachment] as
                    FileDefinition<
                        AttachmentType, AdditionalDefinition
                    >
            )) {
                if (!localNewDocument[specialNames.attachment])
                    localNewDocument[specialNames.attachment] = {}

                if (
                    localOldDocument &&
                    !Object.prototype.hasOwnProperty.call(
                        localOldDocument, name
                    )
                )
                    localOldDocument[specialNames.attachment] = {}

                const newAttachments =
                    localNewDocument[specialNames.attachment] as Attachments

                const newFileNames: Array<keyof Attachments> =
                    Object.keys(newAttachments)
                        .filter((fileName: string): boolean =>
                            // NOTE: "null" or no data marks a removed file.
                            newAttachments[fileName] !== null &&
                            (
                                newAttachments[fileName] as FullAttachment
                            ).data !== null &&
                            fileNameMatchesModelType(
                                type,
                                fileName,
                                property as FileDefinition<
                                    AttachmentType,
                                    AdditionalDefinition
                                >
                            )
                        )

                let oldFileNames: Array<string> = []
                if (localOldDocument) {
                    const oldAttachments =
                        localOldDocument[name] as Attachments
                    oldFileNames = Object.keys(oldAttachments)
                        .filter((fileName: string): boolean =>
                            !(
                                Object.prototype.hasOwnProperty.call(
                                    newAttachments, fileName
                                ) &&
                                (
                                    newAttachments[fileName] === null ||
                                    Object.prototype.hasOwnProperty.call(
                                        newAttachments[fileName], 'data'
                                    ) &&
                                    (
                                        newAttachments[fileName] as
                                            FullAttachment
                                    ).data === null
                                )
                            ) &&
                            Boolean(oldAttachments[fileName]) &&
                            (
                                Object.prototype.hasOwnProperty.call(
                                    oldAttachments[fileName], 'data'
                                ) &&
                                (oldAttachments[fileName] as
                                    FullAttachment
                                ).data !== null ||
                                Object.prototype.hasOwnProperty.call(
                                    oldAttachments[fileName], 'stub'
                                ) &&
                                Boolean((oldAttachments[fileName] as
                                    StubAttachment
                                ).digest)
                            ) &&
                            fileNameMatchesModelType(
                                type,
                                fileName,
                                property as FileDefinition<
                                    AttachmentType,
                                    AdditionalDefinition
                                >
                            )
                        )
                }

                const propertyDefinition = property as
                    PropertyDefinition<
                        AttachmentType, AdditionalDefinition
                    >
                // NOTE: A specific update strategy only holds for its files.
                const updateStrategy =
                    propertyDefinition.updateStrategy ||
                    documentUpdateStrategy

                for (const fileName of newFileNames)
                    runCreatePropertyHook<AttachmentType>(
                        propertyDefinition,
                        localNewDocument,
                        localOldDocument && localOldDocument[name] ?
                            localOldDocument[name] :
                            null,
                        fileName,
                        newAttachments
                    )

                for (const fileName of newFileNames)
                    runUpdatePropertyHook<AttachmentType>(
                        propertyDefinition,
                        localNewDocument,
                        localOldDocument && localOldDocument[name] ?
                            localOldDocument[name] :
                            null,
                        fileName,
                        newAttachments
                    )

                if (typeof propertyDefinition.default === 'undefined') {
                    if (!(
                        propertyDefinition.nullable ||
                        newFileNames.length > 0 ||
                        oldFileNames.length > 0
                    ))
                        throwError(
                            'AttachmentMissing: Missing attachment for ' +
                            `type "${type}"${pathDescription}.`
                        )

                    if (
                        updateStrategy === 'fillUp' &&
                        newFileNames.length === 0 &&
                        oldFileNames.length > 0
                    )
                        for (const fileName of oldFileNames)
                            if (newAttachments[fileName] === null)
                                changedPath = parentNames.concat(
                                    name, fileName, 'file removed'
                                )
                            else
                                // @ts-expect-error Existing old file name
                                newAttachments[fileName] = ((
                                    localOldDocument
                                )[name] as Attachments)[fileName]
                } else if (newFileNames.length === 0)
                    if (oldFileNames.length === 0) {
                        for (
                            const fileName in propertyDefinition.default
                        )
                            if (Object.prototype.hasOwnProperty.call(
                                propertyDefinition.default, fileName
                            )) {
                                newAttachments[fileName] =
                                    propertyDefinition.default[
                                        fileName
                                    ] as AttachmentType
                                changedPath = parentNames.concat(
                                    name, type, 'add default file'
                                )
                            }
                    } else if (updateStrategy === 'fillUp')
                        for (const fileName of oldFileNames)
                            // @ts-expect-error Existing old file name
                            newAttachments[fileName] = ((
                                localOldDocument
                            )[name] as Attachments)[fileName]
            }
            // endregion
        else {
            const propertyDefinition = (
                specifiedPropertyNames.includes(name) ?
                    model[name] :
                    additionalPropertyDefinition
            ) as PropertyDefinition<
                ValueOf<ObjectType>, AdditionalDefinition
            >
            // NOTE: A specific update strategy only holds for its property.
            const updateStrategy =
                propertyDefinition.updateStrategy || documentUpdateStrategy

            runCreatePropertyHook<ValueOf<ObjectType>>(
                propertyDefinition,
                localNewDocument,
                localOldDocument,
                name
            )
            runUpdatePropertyHook<ValueOf<ObjectType>>(
                propertyDefinition,
                localNewDocument,
                localOldDocument,
                name
            )

            if ([null, undefined].includes(
                propertyDefinition.default as null
            )) {
                if (!(
                    propertyDefinition.nullable ||
                    (
                        Object.prototype.hasOwnProperty.call(
                            localNewDocument, name
                        ) &&
                        localNewDocument[name] !== undefined ||
                        localOldDocument &&
                        Object.prototype.hasOwnProperty.call(
                            localOldDocument, name
                        ) &&
                        updateStrategy !== 'replace'
                    ) ||
                    parentNames.length > 0 &&
                    name === typeName
                ))
                    throwError(
                        `MissingProperty: Missing property ` +
                        `"${String(name)}"${pathDescription}.`
                    )

                if (
                    (
                        !Object.prototype.hasOwnProperty.call(
                            localNewDocument, name
                        ) ||
                        localNewDocument[name] === undefined
                    ) &&
                    localOldDocument &&
                    Object.prototype.hasOwnProperty.call(
                        localOldDocument, name
                    )
                )
                    if (updateStrategy === 'fillUp')
                        localNewDocument[name] = localOldDocument[name]
                    else if (updateStrategy === 'replace')
                        changedPath = parentNames.concat(
                            String(name), 'property removed'
                        )
            } else if (!isDefinedPropertyValue(name, localNewDocument))
                if (localOldDocument) {
                    if (
                        localNewDocument[name] !== null &&
                        updateStrategy === 'fillUp'
                    )
                        localNewDocument[name] = localOldDocument[name]
                    else if (updateStrategy === 'migrate') {
                        localNewDocument[name] =
                            propertyDefinition.default as
                                typeof localNewDocument[keyof ObjectType]
                        changedPath = parentNames.concat(
                            String(name), 'migrate default value'
                        )
                    }
                } else {
                    localNewDocument[name] =
                        propertyDefinition.default as
                            typeof localNewDocument[keyof ObjectType]

                    changedPath = parentNames.concat(
                        String(name), 'add default value'
                    )
                }
        }
        // endregion

    return changedPath
}
