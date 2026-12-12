// -*- coding: utf-8 -*-
/** @module databaseHelperParts/document/givenData */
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
import type {Mapping, Primitive, ValueOf} from 'clientnode'

import type {
    Attachment,
    BaseModel,
    DocumentContent,
    FileDefinition,
    FullAttachment,
    PartialFullDocument,
    PropertyDefinition,
    UpdateStrategy
} from '../../type'

import type {DocumentContext, PropertyValueOf} from '../context'
import {throwError} from '../environment'
import {fileNameMatchesModelType, isSameAttachment} from '../generic'
// endregion
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
/**
 * Checks all given properties of the currently checked document: removes
 * unchanged data for incremental updates, rejects unspecified properties and
 * checks access rules, arrays and property contents.
 * @param context - Document context of the currently checked document.
 * @param givenChangedPath - Path of the document's first change so far.
 * @returns Path of the document's first change including property changes.
 */
export const checkGivenData = <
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
    type BaseModelType = BaseModel<
        AttachmentType, AdditionalDefinition, AdditionalPropertiesType
    >
    type PartialFullDocumentType = PartialFullDocument<
        ObjectType, AdditionalPropertiesType
    >
    type PropertyValue = PropertyValueOf<
        ObjectType, AttachmentType, AdditionalPropertiesType
    >

    const {
        additionalPropertyDefinition,
        checkPropertyConstraints,
        checkPropertyContent,
        checkPropertyWriteableMutableNullable,
        model,
        modelConfiguration,
        modelName,
        newDocument: localNewDocument,
        oldDocument: localOldDocument,
        parentNames,
        pathDescription,
        serialize
    } = context
    const specialNames = modelConfiguration.property.name.special
    const {
        id: idName, revision: revisionName, type: typeName
    } = specialNames
    const updateStrategy = context.getUpdateStrategy()
    /**
     * Checks given attachment's writable and mutable constraints.
     * @param file - Attachment specification.
     * @param fileName - Name of the attachment.
     * @param attachment - Given attachment (null or without data to remove
     * it).
     * @param oldAttachment - Stored attachment if existing.
     */
    const checkAttachmentWriteableMutableNullable = (
        file: FileDefinition<AttachmentType, AdditionalDefinition>,
        fileName: string,
        attachment: AttachmentType | null,
        oldAttachment: AttachmentType | null
    ): void => {
        const removed = attachment === null ||
            (attachment as Partial<FullAttachment>).data === null
        const unchanged = Boolean(
            oldAttachment &&
            !removed &&
            isSameAttachment(attachment, oldAttachment)
        )

        // NOTE: Removing a not existing attachment changes nothing.
        if (unchanged || removed && !oldAttachment)
            return

        if (!file.writable)
            throwError(
                `Readonly: Attachment "${fileName}" is not writable` +
                `${pathDescription}.`
            )

        if (
            !file.mutable &&
            oldAttachment &&
            (file.updateStrategy || updateStrategy) !== 'migrate'
        )
            throwError(
                `Immutable: Attachment "${fileName}" is not writable` +
                `${pathDescription}.`
            )

        // NOTE: Not nullable attachments are checked by "checkPresence".
    }

    let changedPath = givenChangedPath

    /**
     * Determines the update strategy of given property: its specific one or
     * the document's one.
     * @param name - Property name.
     * @returns Determined update strategy.
     */
    const determinePropertyUpdateStrategy = (name: string): UpdateStrategy =>
        (
            Object.prototype.hasOwnProperty.call(model, name) ?
                (model[name as keyof typeof model] as
                    undefined | {updateStrategy?: UpdateStrategy}
                )?.updateStrategy :
                additionalPropertyDefinition?.updateStrategy
        ) ||
        updateStrategy

    /// region remove new data which already exists
    if (localOldDocument)
        for (const [name, value] of Object.entries(localNewDocument))
            if (
                determinePropertyUpdateStrategy(name) === 'incremental' &&
                Object.prototype.hasOwnProperty.call(
                    localOldDocument, name
                ) &&
                !modelConfiguration.property.name.reserved.concat(
                    idName,
                    revisionName,
                    specialNames.conflict,
                    specialNames.deleted,
                    specialNames.deletedConflict,
                    specialNames.localSequence,
                    specialNames.revisions,
                    specialNames.revisionsInformation,
                    typeName
                ).includes(name) &&
                (
                    localOldDocument[name] === value ||
                    serialize(localOldDocument[name]) === serialize(value)
                )
            )
                delete localNewDocument[name]
    /// endregion
    for (const [name, newValue] of (
        Object.entries(localNewDocument) as
            Array<[keyof ObjectType, ValueOf<ObjectType>]>
    ))
        if (
            !modelConfiguration.property.name.reserved.concat(
                revisionName,
                specialNames.conflict,
                specialNames.deleted,
                specialNames.deletedConflict,
                specialNames.localSequence,
                specialNames.revisions,
                specialNames.revisionsInformation,
                specialNames.updateStrategy
            ).includes(name as keyof BaseModelType)
        ) {
            if (parentNames.length > 0 && name === typeName) {
                delete localNewDocument[name]
                continue
            }

            let propertyDefinition: (
                typeof model[keyof ObjectType] |
                PropertyDefinition<
                    AdditionalPropertiesType, AdditionalDefinition
                > |
                undefined
            )

            if (Object.prototype.hasOwnProperty.call(model, name))
                propertyDefinition = model[name]
            else if (additionalPropertyDefinition)
                (propertyDefinition as PropertyDefinition<
                    AdditionalPropertiesType, AdditionalDefinition
                >) = additionalPropertyDefinition
            else if (updateStrategy === 'migrate') {
                delete localNewDocument[name]

                changedPath = parentNames.concat(
                    String(name), 'migrate removed property'
                )

                continue
            } else
                throwError(
                    `Property: Given property "${String(name)}" isn't ` +
                    `specified in model "${modelName}"${pathDescription}.`
                )

            // NOTE: Only needed to avoid type check errors.
            if (!propertyDefinition)
                continue

            // region check writable/mutable/nullable
            if (specialNames.attachment === name) {
                /*
                    NOTE: Attachments are compared by content type and data
                    (or digest of stored ones) within the attachments
                    objects. Changed paths are determined by
                    "checkAttachments".
                */
                const attachments = newValue as Attachments
                const oldAttachments = (
                    localOldDocument &&
                    localOldDocument[name] !== null &&
                    typeof localOldDocument[name] === 'object'
                ) ?
                    localOldDocument[name] as Attachments :
                    null

                for (const fileName in attachments)
                    if (Object.prototype.hasOwnProperty.call(
                        attachments, fileName
                    ))
                        for (const type of Object.keys(model[name])) {
                            const file = (
                                model[specialNames.attachment] as
                                    Attachments
                            )[type] as FileDefinition<
                                AttachmentType, AdditionalDefinition
                            >
                            if (fileNameMatchesModelType(
                                type, fileName, file
                            )) {
                                checkAttachmentWriteableMutableNullable(
                                    file,
                                    fileName,
                                    attachments[fileName],
                                    oldAttachments &&
                                    Object.prototype.hasOwnProperty.call(
                                        oldAttachments, fileName
                                    ) ?
                                        oldAttachments[fileName] :
                                        null
                                )

                                break
                            }
                        }

                continue
            }

            const accessResult = checkPropertyWriteableMutableNullable<
                AdditionalPropertiesType | ValueOf<ObjectType>
            >(
                propertyDefinition as PropertyDefinition<
                    AdditionalPropertiesType, AdditionalDefinition
                >,
                localNewDocument,
                localOldDocument,
                name,
                pathDescription
            )
            if (accessResult.changedPath)
                changedPath = accessResult.changedPath
            if (accessResult.handled)
                continue
            // endregion
            const isArrayType = (
                typeof propertyDefinition.type === 'string' &&
                propertyDefinition.type.endsWith('[]') ||
                Array.isArray(propertyDefinition.type) &&
                propertyDefinition.type.length &&
                Array.isArray(propertyDefinition.type[0])
            )
            if (
                isArrayType &&
                ![null, undefined].includes(newValue as null)
            ) {
                const newProperty = newValue as Array<DocumentContent>
                // region check arrays
                if (!Array.isArray(newProperty))
                    throwError(
                        `PropertyType: Property "${String(name)}" isn't ` +
                        `of type "array -> ` +
                        `${propertyDefinition.type as string}" (given` +
                        `"${serialize(newProperty)}")${pathDescription}.`
                    )
                else if (
                    typeof propertyDefinition.minimumNumber ===
                        'number' &&
                    newProperty.length <
                        propertyDefinition.minimumNumber
                )
                    throwError(
                        `MinimumArrayLength: Property "${String(name)}" ` +
                        `(array of length ${String(newProperty.length)})` +
                        ` doesn't fulfill minimum array length of ` +
                        (
                            propertyDefinition.minimumNumber as
                                unknown as
                                string
                        ) +
                        `${pathDescription}.`
                    )
                else if (
                    typeof propertyDefinition.maximumNumber ===
                        'number' &&
                    propertyDefinition.maximumNumber <
                        newProperty.length
                )
                    throwError(
                        `MaximumArrayLength: Property "${String(name)}" ` +
                        `(array of length ${String(newProperty.length)})` +
                        ` doesn't fulfill maximum array length of ` +
                        (
                            propertyDefinition.maximumNumber as
                                unknown as
                                string
                        ) +
                        `${pathDescription}.`
                    )

                checkPropertyConstraints<PropertyValue>(
                    newProperty as PropertyValue,
                    String(name),
                    propertyDefinition as PropertyDefinition<
                        AdditionalPropertiesType, AdditionalDefinition
                    >,
                    localOldDocument &&
                    Object.prototype.hasOwnProperty.call(
                        localOldDocument, name
                    ) &&
                    localOldDocument[name] ||
                    undefined,
                    [
                        'arrayConstraintExecution',
                        'arrayConstraintExpression'
                    ]
                )
                /// region check/migrate array content
                const propertyDefinitionCopy = {} as PropertyDefinition<
                    ValueOf<ObjectType>, AdditionalDefinition
                >
                for (const key in propertyDefinition)
                    if (Object.prototype.hasOwnProperty.call(
                        propertyDefinition, key
                    ))
                        if (key === 'type') {
                            const type =
                                propertyDefinition[key] as
                                    Array<string> | string
                            if (Array.isArray(propertyDefinition[key]))
                                propertyDefinitionCopy[key] = (
                                    type as Array<string>
                                )[0]
                            else
                                propertyDefinitionCopy[key] = [(
                                    type as string
                                ).substring(0, type.length - '[]'.length)]
                        } else
                            (propertyDefinitionCopy[
                                key as keyof PropertyDefinition<
                                    ValueOf<ObjectType>,
                                    AdditionalDefinition
                                >
                            ] as Primitive) = propertyDefinition[
                                key as keyof PropertyDefinition<
                                    ValueOf<ObjectType>,
                                    AdditionalDefinition
                                >
                            ] as Primitive
                //// region check each array item
                const checkedItems: Array<DocumentContent> = []
                for (const [index, value] of newProperty.entries()) {
                    const checkedItem = checkPropertyContent<
                        ValueOf<ObjectType>
                    >(
                        value as ValueOf<ObjectType>,
                        `${String(index + 1)}. value in "${String(name)}"`,
                        propertyDefinitionCopy,
                        undefined
                    ).newValue as DocumentContent
                    // Items resulting in no value are removed.
                    if (![null, undefined].includes(checkedItem as null))
                        checkedItems.push(checkedItem)
                }
                // NOTE: Update in place since the document references it.
                newProperty.splice(
                    0, newProperty.length, ...checkedItems
                )
                //// endregion
                if (!(
                    propertyDefinition.preventVersionCreation &&
                    determinePropertyUpdateStrategy(String(name)) !==
                        'migrate' ||
                    localOldDocument &&
                    Object.prototype.hasOwnProperty.call(
                        localOldDocument, name
                    ) &&
                    Array.isArray(localOldDocument[name]) &&
                    (
                        localOldDocument[name] as Array<DocumentContent>
                    ).length === newProperty.length &&
                    serialize(localOldDocument[name]) ===
                        serialize(newProperty)
                ))
                    changedPath =
                        parentNames.concat(String(name), 'array updated')
                /// endregion
                // endregion
            } else {
                const oldValue: unknown =
                    (
                        localOldDocument &&
                        Object.prototype.hasOwnProperty.call(
                            localOldDocument, name
                        )
                    ) ?
                        localOldDocument[name] :
                        undefined

                const result = isArrayType ?
                    {newValue: null, changedPath: []} :
                    checkPropertyContent<ValueOf<ObjectType>>(
                        newValue,
                        String(name),
                        propertyDefinition as PropertyDefinition<
                            ValueOf<ObjectType>, AdditionalDefinition
                        >,
                        oldValue as ValueOf<ObjectType>
                    )

                localNewDocument[name] = result.newValue as
                    PartialFullDocumentType[keyof ObjectType]

                if (result.changedPath.length)
                    changedPath = result.changedPath

                // NOTE: Do not use "newValue" here anymore.
                if (localNewDocument[name] === null)
                    if (oldValue === undefined) {
                        if (
                            determinePropertyUpdateStrategy(String(name)) ===
                                'fillUp'
                        )
                            delete localNewDocument[name]
                    } else
                        changedPath = parentNames.concat(
                            String(name), 'property removed'
                        )

                if (localNewDocument[name] === undefined)
                    delete localNewDocument[name]
            }
        }

    return changedPath
}
