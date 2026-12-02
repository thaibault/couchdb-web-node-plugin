// -*- coding: utf-8 -*-
/** @module databaseHelperParts/property/hooks */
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
    DocumentContent,
    EvaluationError,
    EvaluationResult,
    PartialFullDocument,
    PropertyDefinition,
    PropertyScope
} from '../../type'

import type {
    CheckPropertyContent, PropertyContext, PropertyValueOf
} from '../context'
import {throwError} from '../environment'
// endregion
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
/**
 * Creates runners for property create and update hooks.
 * @param context - Property context of the currently checked document.
 * @param checkPropertyContent - Property content checker to provide to hook
 * scopes.
 * @returns Mapping of property hook runners.
 */
export const createPropertyHooks = <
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
        checkPropertyContent: CheckPropertyContent<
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
    type Attachments = Mapping<AttachmentType | null>

    const {
        evaluate,
        ignoreIfNoOldDocument,
        model,
        parentNames,
        pathDescription
    } = context

    /**
     * Runs given property's create hooks if the property is newly created
     * and sets their (defined) results as property value.
     * @param propertyDefinition - Property specification.
     * @param newDocument - Document to update.
     * @param oldDocument - Previous version of the document.
     * @param name - Property or attachment name.
     * @param attachmentsTarget - Attachments to write results to instead
     * of the document.
     */
    const runCreatePropertyHook = <Type extends PropertyValue>(
        propertyDefinition: PropertyDefinition<Type, AdditionalDefinition>,
        newDocument: PartialFullDocumentType,
        oldDocument: null | PartialFullDocumentType,
        name: (keyof Attachments) | (keyof PartialFullDocumentType),
        attachmentsTarget?: Attachments
    ) => {
        const updateStrategy = context.getUpdateStrategy()
        const {modelName} = context

        const localUpdateStrategy =
            propertyDefinition.updateStrategy || updateStrategy

        if (
            !oldDocument ||
            !(
                Object.prototype.hasOwnProperty.call(oldDocument, name) ||
                Object.prototype.hasOwnProperty.call(newDocument, name) ||
                propertyDefinition.nullable ||
                Object.prototype.hasOwnProperty.call(
                    propertyDefinition, 'default'
                )
            )
        )
            for (const type of [
                'createExecution', 'createExpression'
            ] as const)
                if (Object.prototype.hasOwnProperty.call(
                    propertyDefinition, type
                )) {
                    type Scope = PropertyScope<
                        ObjectType,
                        null | Type | undefined,
                        PropertyValue,
                        AttachmentType,
                        AdditionalDefinition,
                        AdditionalPropertiesType
                    >

                    let result:(
                        EvaluationResult<
                            PartialFullDocumentType,
                            null | Type | undefined,
                            PropertyValue,
                            AttachmentType,
                            AdditionalDefinition,
                            AdditionalPropertiesType,
                            Scope
                        > |
                        undefined
                    ) = undefined

                    try {
                        result = evaluate<null | Type | undefined, Scope>(
                            propertyDefinition[type],
                            type.endsWith('Expression'),
                            {
                                attachmentsTarget,

                                checkPropertyContent,

                                model,
                                modelName,
                                name: String(name),
                                type,

                                newDocument,
                                oldDocument,

                                newValue: undefined,
                                oldValue: undefined,

                                parentNames,
                                pathDescription,

                                propertyDefinition: propertyDefinition,

                                updateStrategy: localUpdateStrategy,
                                ignoreIfNoOldDocument
                            }
                        )
                    } catch (error) {
                        if (((error: unknown): error is EvaluationError =>
                            Object.prototype.hasOwnProperty.call(
                                error, 'compilation'
                            )
                        )(error))
                            throwError(
                                `Compilation: Hook "${type}" has ` +
                                `invalid code "${error.code}" for ` +
                                `property "${String(name)}": ` +
                                `"${error.message ?? 'unknown'}"` +
                                `${pathDescription}.`
                            )

                        if (((error: unknown): error is EvaluationError =>
                            Object.prototype.hasOwnProperty.call(
                                error, 'runtime'
                            )
                        )(error))
                            throwError(
                                `Runtime: Hook "${type}" has throw ` +
                                `an error with code "${error.code}" for ` +
                                `property "${String(name)}": ` +
                                `"${error.message ?? 'unknown'}"` +
                                `${pathDescription}.`
                            )

                        if (!Object.prototype.hasOwnProperty.call(
                            error, 'empty'
                        ))
                            throw error
                    }

                    if (
                        result &&
                        ![null, undefined].includes(result.result as null)
                    )
                        if (attachmentsTarget)
                            attachmentsTarget[name as keyof Attachments] =
                                result.result as unknown as AttachmentType
                        else
                            (newDocument[name] as Type) =
                                result.result as Type
                }
    }

    /**
     * Trims and nullifies empty property values as configured and runs
     * given property's update hooks setting their results as property
     * value.
     * @param propertyDefinition - Property specification.
     * @param newDocument - Document to update.
     * @param oldDocument - Previous version of the document.
     * @param name - Property or attachment name.
     * @param attachmentsTarget - Attachments to write results to instead
     * of the document.
     */
    const runUpdatePropertyHook = <Type extends PropertyValue>(
        propertyDefinition: PropertyDefinition<Type, AdditionalDefinition>,
        newDocument: PartialFullDocumentType,
        oldDocument: null | PartialFullDocumentType,
        name: (keyof Attachments) | (keyof PartialFullDocumentType),
        attachmentsTarget?: Attachments
    ) => {
        const updateStrategy = context.getUpdateStrategy()
        const {modelName} = context

        const localUpdateStrategy =
            propertyDefinition.updateStrategy || updateStrategy

        if (!attachmentsTarget) {
            if (!(
                propertyDefinition.runUpdateHookAlways ||
                Object.prototype.hasOwnProperty.call(newDocument, name)
            ))
                return

            if (
                propertyDefinition.trim &&
                typeof newDocument[name] === 'string'
            )
                (newDocument[name] as string) =
                    (newDocument[name] as string).trim()

            if (
                propertyDefinition.emptyEqualsNull &&
                (
                    newDocument[name] === '' ||
                    Array.isArray(newDocument[name]) &&
                    (
                        newDocument[name] as Array<DocumentContent>
                    ).length === 0 ||
                    newDocument[name] !== null &&
                    typeof newDocument[name] === 'object' &&
                    Object.keys(newDocument).length === 0
                )
            )
                (newDocument[name] as null) = null
        }


        for (const type of [
            'updateExecution', 'updateExpression'
        ] as const)
            if (Object.prototype.hasOwnProperty.call(
                propertyDefinition, type
            ))
                try {
                    const result = evaluate<
                        Type,
                        PropertyScope<
                            ObjectType,
                            Type,
                            PropertyValue,
                            AttachmentType,
                            AdditionalDefinition,
                            AdditionalPropertiesType
                        >
                    >(
                        propertyDefinition[type],
                        type.endsWith('Expression'),
                        {
                            attachmentsTarget,

                            checkPropertyContent,

                            model,
                            modelName,
                            name: String(name),
                            type,

                            newDocument,
                            oldDocument,

                            newValue: newDocument[name] as Type,
                            oldValue:
                                (oldDocument && oldDocument[name]) as Type,

                            parentNames,
                            pathDescription,

                            propertyDefinition: propertyDefinition,

                            updateStrategy: localUpdateStrategy,
                            ignoreIfNoOldDocument
                        }
                    )

                    if (attachmentsTarget)
                        attachmentsTarget[name as keyof Attachments] =
                            result.result as AttachmentType
                    else if (result.result !== undefined)
                        (newDocument[name] as Type) = result.result
                } catch (error) {
                    if (((error: unknown): error is EvaluationError =>
                        Object.prototype.hasOwnProperty.call(
                            error, 'compilation'
                        )
                    )(error))
                        throwError(
                            `Compilation: Hook "${type}" has invalid ` +
                            `code "${error.code}" for property "` +
                            `${String(name)}": ` +
                            `"${error.message ?? 'unknown'}"` +
                            `${pathDescription}.`
                        )

                    if (((error: unknown): error is EvaluationError =>
                        Object.prototype.hasOwnProperty.call(
                            error, 'runtime'
                        )
                    )(error))
                        throwError(
                            `Runtime: Hook "${type}" has throw an error` +
                            ` with code "${error.code}" for property ` +
                            `"${String(name)}": ` +
                            `"${error.message ?? 'unknown'}"` +
                            `${pathDescription}.`
                        )

                    if (!Object.prototype.hasOwnProperty.call(
                        error, 'empty'
                    ))
                        throw error
                }
    }

    return {runCreatePropertyHook, runUpdatePropertyHook}
}
