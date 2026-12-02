// -*- coding: utf-8 -*-
/** @module databaseHelperParts/property/content */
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
    CheckedDocumentResult,
    CheckedPropertyResult,
    DateRepresentationType,
    Model,
    PartialFullDocument,
    PropertyDefinition,
    SelectionOption,
    TypeDefinition,
    UpdateStrategy
} from '../../type'

import type {PropertyContext, PropertyValueOf} from '../context'
import {log, throwError} from '../environment'
import {normalizeDateTime} from '../generic'
// endregion
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
/**
 * Creates a checker validating property values against their specified types,
 * ranges, selections, patterns and constraints.
 * @param context - Property context of the currently checked document.
 * @param checkPropertyConstraints - Property constraint checker.
 * @returns Property checker.
 */
export const createPropertyContentChecker = <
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
        >,
        checkPropertyConstraints: <
            Type extends PropertyValueOf<
                ObjectType, AttachmentType, AdditionalPropertiesType
            >
        >(
            newValue: Type,
            name: string,
            propertyDefinition: PropertyDefinition<Type, AdditionalDefinition>,
            oldValue?: Type
        ) => void
    ) => {
    type PropertyValue = PropertyValueOf<
        ObjectType, AttachmentType, AdditionalPropertiesType
    >
    type PartialFullDocumentType = PartialFullDocument<
        ObjectType, AdditionalPropertiesType
    >
    type ModelType = Model<
        ObjectType,
        AttachmentType,
        AdditionalDefinition,
        AdditionalPropertiesType
    >

    const {
        checkDocument,
        modelConfiguration,
        models,
        parentNames,
        pathDescription,
        saveDateTimeAsNumber,
        serialize
    } = context
    const idName = modelConfiguration.property.name.special.id

    /**
     * Checks given property value against its specified types, ranges,
     * selections, patterns and constraints.
     * @param newValue - New property value.
     * @param name - Property name.
     * @param propertyDefinition - Property specification.
     * @param oldValue - Old property value.
     * @returns Object holding the (normalized) new value and the path of
     * its first change.
     */
    const checkPropertyContent = <Type extends PropertyValue>(
        newValue: Type,
        name: string,
        propertyDefinition: PropertyDefinition<Type, AdditionalDefinition>,
        oldValue?: Type
    ): CheckedPropertyResult<Type> => {
        const updateStrategy = context.getUpdateStrategy()

        const localUpdateStrategy: UpdateStrategy =
            propertyDefinition.updateStrategy || updateStrategy

        let changedPath: Array<string> = []
        // region type
        const types = ([] as Array<TypeDefinition>).concat(
            propertyDefinition.type ? propertyDefinition.type : []
        )
        let nestedObjectTypeMatched = false
        let typeMatched = false
        for (const type of types)
            if (
                typeof type === 'string' &&
                Object.prototype.hasOwnProperty.call(models, type) ||
                typeof type === 'object'
            ) {
                const modelName =
                    typeof type === 'string' ? type : 'in-place'

                if (
                    typeof newValue === 'object' &&
                    Object.getPrototypeOf(newValue) === Object.prototype
                ) {
                    let result: (
                        CheckedDocumentResult<
                            ObjectType, AdditionalPropertiesType
                        > |
                        undefined
                        )

                    try {
                        result = checkDocument(
                            newValue as PartialFullDocumentType,
                            oldValue as null | PartialFullDocumentType,
                            modelName,
                            typeof type === 'string' ?
                                models[type] :
                                (type as ModelType),
                            parentNames.concat(name),
                            localUpdateStrategy
                        )
                    } catch (error) {
                        /*
                            NOTE: A nested document marked to be ignored if
                            it has no old version (e.g. since it has been
                            removed concurrently) is no type mismatch. Only
                            this property is left out of the update, all
                            other changes are kept.
                        */
                        if (
                            typeof (
                                error as Partial<{forbidden: unknown}> | null
                            )?.forbidden === 'string' &&
                            (error as {forbidden: string}).forbidden
                                .startsWith('NoChange:')
                        )
                            return {newValue: undefined, changedPath}

                        const errorMessage = (
                            (
                                error as Partial<Error> | undefined
                            )?.message ??
                            'unknown'
                        )

                        if (types.length === 1)
                            throwError(
                                `NestedType: Under key "${name}" isn't ` +
                                `of type "${modelName}" (given ` +
                                `"${serialize(newValue)}" of type ` +
                                `${typeof newValue}) Issue is ` +
                                `"${errorMessage}"${pathDescription}.`
                            )
                        else
                            void log.debug(
                                `Tried to match "${serialize(newValue)}"`,
                                `with type "${modelName}". Got error:`,
                                `"${errorMessage}"`
                            )
                    }

                    if (result) {
                        if (result.changedPath.length)
                            changedPath = result.changedPath
                        newValue = result.newDocument as Type
                        if (serialize(newValue) === serialize({}))
                            return {newValue: undefined, changedPath}

                        nestedObjectTypeMatched = true
                        typeMatched = true
                        break
                    }
                } else if (types.length === 1)
                    throwError(
                        `NestedType: Under key "${name}" isn't of type ` +
                        `"${modelName}" (given "${serialize(newValue)}" ` +
                        `of type ${typeof newValue})${pathDescription}.`
                    )
            } else if (type === 'DateTime') {
                const initialNewValue: unknown = newValue

                newValue = normalizeDateTime(
                    newValue as DateRepresentationType,
                    saveDateTimeAsNumber
                ) as Type

                if (
                    saveDateTimeAsNumber &&
                    (typeof newValue !== 'number' || isNaN(newValue)) ||
                    !saveDateTimeAsNumber &&
                    typeof newValue !== 'string'
                ) {
                    if (types.length === 1)
                        throwError(
                            `PropertyType: Property "${name}" isn't of ` +
                            `(valid) type "DateTime" (given "` +
                            (
                                serialize(initialNewValue)
                                    .replace(/^"/, '')
                                    .replace(/"$/, '')
                            ) +
                            `" of type "${typeof initialNewValue}")` +
                            `${pathDescription}.`
                        )
                } else {
                    typeMatched = true
                    break
                }
            } else if (
                typeof type === 'string' &&
                ['boolean', 'integer', 'number', 'string'].includes(type)
            )
                if (
                    typeof newValue === 'number' && isNaN(newValue) ||
                    !(type === 'integer' || typeof newValue === type) ||
                    type === 'integer' &&
                    parseInt(newValue as string, 10) !== newValue
                ) {
                    if (types.length === 1)
                        throwError(
                            `PropertyType: Property "${name}" isn't of ` +
                            `(valid) type "${type}" (given ` +
                            `"${serialize(newValue)}" of type ` +
                            `"${typeof newValue}")${pathDescription}.`
                        )
                } else {
                    typeMatched = true
                    break
                }
            else if (
                typeof type === 'string' && type.startsWith('foreignKey:')
            ) {
                const foreignKeyType = (
                    models[type.substring('foreignKey:'.length)][idName] as
                        PropertyDefinition
                ).type as string
                if (foreignKeyType === typeof newValue) {
                    typeMatched = true
                    break
                } else if (types.length === 1)
                    throwError(
                        `PropertyType: Foreign key property "${name}" ` +
                        `isn't of type "${foreignKeyType}" (given ` +
                        `"${serialize(newValue)}" of type ` +
                        `"${typeof newValue}")${pathDescription}.`
                    )
            } else if (
                type === 'any' || serialize(newValue) === serialize(type)
            ) {
                typeMatched = true
                break
            } else if (types.length === 1)
                throwError(
                    `PropertyType: Property "${name}" isn't value ` +
                    `"${String(type)}" (given "` +
                    serialize(newValue)
                        .replace(/^"/, '')
                        .replace(/"$/, '') +
                    `" of type "${typeof newValue}")${pathDescription}.`
                )

        if (!typeMatched)
            throwError(
                'PropertyType: None of the specified types "' +
                (
                    types
                        .map((type) =>
                            typeof type === 'string' ? type : 'in-place'
                        )
                        .join('", "')
                ) +
                `" for property "${name}" matches value "` +
                serialize(newValue)
                    .replace(/^"/, '')
                    .replace(/"$/, '') +
                `${newValue as string}" of type "${typeof newValue}"` +
                `${pathDescription}.`
            )
        // endregion
        // region range
        if (typeof newValue === 'string') {
            if (
                typeof propertyDefinition.minimumLength === 'number' &&
                newValue.length < propertyDefinition.minimumLength
            )
                throwError(
                    `MinimalLength: Property "${name}" must have ` +
                    'minimal length ' +
                    (propertyDefinition.minimumLength as
                        unknown as
                        string
                    ) +
                    ` (given ${newValue as string} with length ` +
                    `${String((newValue as string).length)})` +
                    `${pathDescription}.`
                )
            if (
                typeof propertyDefinition.maximumLength === 'number' &&
                newValue.length > propertyDefinition.maximumLength
            )
                throwError(
                    `MaximalLength: Property "${name}" must have ` +
                    'maximal length ' +
                    (
                        propertyDefinition.maximumLength as
                            unknown as
                            string
                    ) +
                    ` (given ${newValue as string} with length ` +
                    `${String((newValue as string).length)})` +
                    `${pathDescription}.`
                )
        }
        if (typeof newValue === 'number') {
            if (
                typeof propertyDefinition.minimum === 'number' &&
                newValue < propertyDefinition.minimum
            )
                throwError(
                    `Minimum: Property "${name}" (type ` +
                    ([] as Array<string>)
                        .concat(propertyDefinition.type as string)
                        .join(' or ') +
                    ') must satisfy a minimum of ' +
                    (
                        propertyDefinition.minimum as
                            unknown as
                            string
                    ) +
                    ` (given ${String(newValue)} is too low)` +
                    `${pathDescription}.`
                )
            if (
                typeof propertyDefinition.maximum === 'number' &&
                newValue > propertyDefinition.maximum
            )
                throwError(
                    `Maximum: Property "${name}" (type ` +
                    ([] as Array<string>)
                        .concat(propertyDefinition.type as string)
                        .join(' or ') +
                    ') must satisfy a maximum of ' +
                    (
                        propertyDefinition.maximum as
                            unknown as
                            string
                    ) +
                    ` (given ${String(newValue)} is too high)` +
                    `${pathDescription}.`
                )
        }
        // endregion
        // region selection
        if (propertyDefinition.selection) {
            let selection =
                Array.isArray(propertyDefinition.selection) ?
                    propertyDefinition.selection.map(
                        (value: unknown): unknown =>
                            (
                                value as SelectionOption | undefined
                            )?.value === undefined ?
                                value :
                                (value as SelectionOption).value
                    ) :
                    Object.keys(propertyDefinition.selection)

            if (propertyDefinition.type === 'DateTime')
                selection =
                    (selection as Array<DateRepresentationType>)
                        .map((value) => normalizeDateTime(
                            value, saveDateTimeAsNumber
                        ))

            if (!selection.includes(newValue))
                throwError(
                    `Selection: Property "${name}" (type ` +
                    ([] as Array<string>)
                        .concat(propertyDefinition.type as string)
                        .join(' or ') +
                    `) should be one of "${selection.join('", "')}". ` +
                    `But is "${newValue as string}"${pathDescription}.`
                )
        }
        // endregion
        // region pattern
        if (propertyDefinition.pattern) {
            const patterns = (
                [] as Array<RegExp | string>
            ).concat(propertyDefinition.pattern)
            let matched = false
            for (const pattern of patterns)
                if (new RegExp(pattern).test(newValue as string)) {
                    matched = true
                    break
                }
            if (!matched)
                throwError(
                    `PatternMatch: Property "${name}" should ` +
                    'match regular expression pattern ' +
                    `"${patterns.join('", "')}" (given ` +
                    `"${newValue as string}")${pathDescription}.`
                )
        }
        if (propertyDefinition.invertedPattern)
            for (const pattern of (
                [] as Array<RegExp | string>
            ).concat(propertyDefinition.invertedPattern))
                if (new RegExp(pattern).test(newValue as string))
                    throwError(
                        `InvertedPatternMatch: Property "${name}" ` +
                        'should not match regular expression pattern ' +
                        `${String(pattern)} (given ` +
                        `"${String(newValue)}")${pathDescription}.`
                    )
        // endregion
        checkPropertyConstraints<Type>(
            newValue, name, propertyDefinition, oldValue
        )

        if (
            // NOTE: Nested object should formulate its changed path than.
            !nestedObjectTypeMatched &&
            (
                !propertyDefinition.preventVersionCreation ||
                updateStrategy === 'migrate'
            ) &&
            serialize(newValue) !== serialize(oldValue)
        )
            changedPath = parentNames.concat(name, 'value updated')

        return {newValue, changedPath}
    }

    return checkPropertyContent
}
