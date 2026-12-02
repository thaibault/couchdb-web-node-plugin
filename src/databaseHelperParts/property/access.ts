// -*- coding: utf-8 -*-
/** @module databaseHelperParts/property/access */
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
    Attachment,
    BasePropertyDefinition,
    PartialFullDocument,
    UpdateStrategy
} from '../../type'

import type {PropertyContext, PropertyValueOf} from '../context'
import {throwError} from '../environment'
// endregion
export interface CheckedAccessResult {
    changedPath?: Array<string>
    handled: boolean
}
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
/**
 * Creates a checker for property writable, mutable and nullable constraints.
 * @param context - Property context of the currently checked document.
 * @returns Property checker.
 */
export const createPropertyAccessChecker = <
    ObjectType extends object = object,
    AttachmentType extends Attachment = Attachment,
    AdditionalDefinition extends object = Mapping<unknown>,
    AdditionalPropertiesType = unknown
>(
        context: PropertyContext<
            ObjectType,
            AttachmentType,
            AdditionalDefinition,
            AdditionalPropertiesType
        >
    ) => {
    type PropertyValue = PropertyValueOf<
        ObjectType, AttachmentType, AdditionalPropertiesType
    >
    type PartialFullDocumentType = PartialFullDocument<
        ObjectType, AdditionalPropertiesType
    >
    type PropertyName = keyof PartialFullDocumentType

    const {modelConfiguration, parentNames, serialize} = context
    const specialNames = modelConfiguration.property.name.special
    const {id: idName, revision: revisionName} = specialNames

    /**
     * Checks given property's writable, mutable and nullable constraints
     * and removes unchanged or nulled values from the new document if
     * appropriate.
     * @param propertyDefinition - Property specification.
     * @param newDocument - Document to check.
     * @param oldDocument - Previous version of the document.
     * @param name - Property name.
     * @param pathDescription - Description of the property path for error
     * messages.
     * @returns An object indicating whether the property is already fully
     * handled and needs no further checks and the path of a change if one
     * happened.
     */
    const checkPropertyWriteableMutableNullable = <
        Type extends PropertyValue
    >(
            propertyDefinition: BasePropertyDefinition<
                Type, AdditionalDefinition
            >,
            newDocument: PartialFullDocumentType,
            oldDocument: null | PartialFullDocumentType,
            name: PropertyName,
            pathDescription: string
        ): CheckedAccessResult => {
        const updateStrategy = context.getUpdateStrategy()

        const localUpdateStrategy: UpdateStrategy =
            propertyDefinition.updateStrategy || updateStrategy
        const value = newDocument[name] as Type
        // region writable
        if (!propertyDefinition.writable)
            if (oldDocument)
                if (
                    Object.prototype.hasOwnProperty.call(
                        oldDocument, name
                    ) &&
                    serialize(value) === serialize(oldDocument[name])
                ) {
                    if (
                        name !== idName &&
                        localUpdateStrategy === 'incremental'
                    )
                        delete newDocument[name]

                    return {handled: true}
                } else
                    throwError(
                        `Readonly: Property ${String(name)}" is` +
                        'not writable (old document ' +
                        `"${serialize(oldDocument)}")${pathDescription}.`
                    )
            else
                throwError(
                    `Readonly: Property "${String(name)}" is not ` +
                    `writable${pathDescription}.`
                )
        // endregion
        // region mutable
        if (
            !propertyDefinition.mutable &&
            oldDocument &&
            Object.prototype.hasOwnProperty.call(oldDocument, name)
        )
            if (serialize(value) === serialize(oldDocument[name])) {
                if (
                    localUpdateStrategy === 'incremental' &&
                    !modelConfiguration.property.name.reserved.concat(
                        specialNames.deleted, idName, revisionName
                    ).includes(String(name))
                )
                    delete newDocument[name]

                return {handled: true}
            } else if (localUpdateStrategy !== 'migrate')
                throwError(
                    `Immutable: Property "${String(name)}" is not ` +
                    `writable. Trying to update from ` +
                    `"${String(oldDocument[name])}" to ` +
                    `"${String(value)}" (old document ` +
                    `"${serialize(oldDocument)}")${pathDescription}.`
                )
        // endregion
        // region nullable
        if (value === null)
            if (propertyDefinition.nullable) {
                if (
                    localUpdateStrategy !== 'incremental' ||
                    !oldDocument ||
                    oldDocument[name] === undefined
                )
                    delete newDocument[name]

                if (
                    oldDocument &&
                    Object.prototype.hasOwnProperty.call(oldDocument, name)
                )
                    return {
                        changedPath: parentNames.concat(
                            String(name), 'delete property'
                        ),
                        handled: true
                    }

                return {handled: true}
            } else
                throwError(
                    `NotNull: Property "${String(name)}" should not be ` +
                    `"null"${pathDescription}.`
                )
        // endregion
        return {handled: false}
    }

    return checkPropertyWriteableMutableNullable
}
