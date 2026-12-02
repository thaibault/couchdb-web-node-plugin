// -*- coding: utf-8 -*-
/** @module databaseHelperParts/property/constraints */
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
    ConstraintKey,
    DatabaseError,
    EvaluationErrorData,
    EvaluationResult,
    PropertyDefinition,
    PropertyScope,
    UpdateStrategy
} from '../../type'

import type {
    CheckPropertyContent, PropertyContext, PropertyValueOf
} from '../context'
import {throwError} from '../environment'
import {determineTrimmedString} from '../generic'
// endregion
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
/**
 * Creates a checker evaluating property constraint hooks.
 * @param context - Property context of the currently checked document.
 * @param checkPropertyContent - Property content checker to provide to hook
 * scopes.
 * @returns Property checker.
 */
export const createPropertyConstraintsChecker = <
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

    const {
        evaluate,
        ignoreIfNoOldDocument,
        model,
        oldDocument: localOldDocument,
        parentNames,
        pathDescription,
        serialize
    } = context

    /**
     * Evaluates given property's constraint hooks of given types and
     * throws if any of them is not satisfied.
     * @param newValue - New property value.
     * @param name - Property name.
     * @param propertyDefinition - Property specification.
     * @param oldValue - Old property value.
     * @param types - Constraint types to check.
     */
    const checkPropertyConstraints = <Type extends PropertyValue>(
        newValue: Type,
        name: string,
        propertyDefinition: PropertyDefinition<Type, AdditionalDefinition>,
        oldValue?: Type,
        types: Array<ConstraintKey> = [
            'constraintExecution', 'constraintExpression'
        ]
    ) => {
        const updateStrategy = context.getUpdateStrategy()
        const {modelName, newDocument: localNewDocument} = context

        const localUpdateStrategy: UpdateStrategy =
            propertyDefinition.updateStrategy || updateStrategy

        for (const type of types)
            if (Object.prototype.hasOwnProperty.call(
                propertyDefinition, type
            )) {
                type Scope = PropertyScope<
                    ObjectType,
                    Type,
                    PropertyValue,
                    AttachmentType,
                    AdditionalDefinition,
                    AdditionalPropertiesType
                >

                let result:(
                    EvaluationResult<
                        ObjectType,
                        boolean | undefined,
                        PropertyValue,
                        AttachmentType,
                        AdditionalDefinition,
                        AdditionalPropertiesType,
                        Scope
                    > |
                    undefined
                ) = undefined
                try {
                    result = evaluate<boolean, Scope>(
                        // @ts-expect-error "prop...S..[type]" is optional.
                        propertyDefinition[type].evaluation,
                        type.endsWith('Expression'),
                        {
                            checkPropertyContent,

                            model,
                            modelName,
                            name,
                            type,

                            newDocument: localNewDocument,
                            newValue,
                            oldDocument: localOldDocument,
                            oldValue,

                            parentNames,
                            pathDescription,

                            propertyDefinition: propertyDefinition,

                            updateStrategy: localUpdateStrategy,
                            ignoreIfNoOldDocument
                        }
                    )
                } catch (error) {
                    if (((
                        error: unknown
                    ): error is DatabaseError & EvaluationErrorData =>
                        Object.prototype.hasOwnProperty.call(
                            error, 'compilation'
                        )
                    )(error))
                        throwError(
                            `Compilation: Hook "${type}" has invalid` +
                            ` code "${error.code}": ` +
                            `"${error.message ?? 'unknown'}"` +
                            `${pathDescription}.`
                        )

                    if (((
                        error: unknown
                    ): error is DatabaseError & EvaluationErrorData =>
                        Object.prototype.hasOwnProperty.call(
                            error, 'runtime'
                        )
                    )(error))
                        throwError(
                            `Runtime: Hook "${type}" has throw an ` +
                            `error with code "${error.code}": ` +
                            `"${error.message ?? 'unknown'}"` +
                            `${pathDescription}.`
                        )

                    if (!Object.prototype.hasOwnProperty.call(
                        error, 'empty'
                    ))
                        throw error
                }

                if (result && !result.result) {
                    const description = determineTrimmedString(
                        propertyDefinition[type]?.description
                    )

                    throwError(
                        type.charAt(0).toUpperCase() +
                        `${type.substring(1)}: ` +
                        (description ?
                            /*
                                eslint-disable
                                @typescript-eslint/no-implied-eval,
                                @typescript-eslint/no-unsafe-call
                            */
                            new Function(
                                ...Object.keys(result.scope),
                                `return ${description}`
                            )(...Object.values(result.scope) as
                                Array<unknown>
                            ) as string :
                            `Property "${name}" should satisfy ` +
                            `constraint "${result.code}" (given ` +
                            `"${serialize(newValue)}")${pathDescription}.`
                            /*
                                eslint-enable
                                @typescript-eslint/no-implied-eval,
                                @typescript-eslint/no-unsafe-call
                            */
                        )
                    )
                }
            }
    }

    return checkPropertyConstraints
}
