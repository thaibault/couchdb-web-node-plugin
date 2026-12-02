// -*- coding: utf-8 -*-
/** @module databaseHelperParts/document/constraints */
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
    CommonScope,
    Constraint,
    EvaluationError,
    EvaluationResult,
    SpecialPropertyNames
} from '../../type'

import type {DocumentContext, PropertyValueOf} from '../context'
import {throwError} from '../environment'
// endregion
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
/**
 * Evaluates the model level constraints of the currently checked document
 * and throws if any of them is not satisfied.
 * @param context - Document context of the currently checked document.
 */
export const checkDocumentConstraints = <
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
        >
    ): void => {
    type PropertyValue = PropertyValueOf<
        ObjectType, AttachmentType, AdditionalPropertiesType
    >

    const {
        checkPropertyContent,
        evaluate,
        ignoreIfNoOldDocument,
        model,
        modelName,
        newDocument: localNewDocument,
        oldDocument: localOldDocument,
        parentNames,
        pathDescription,
        serialize
    } = context
    const specialNames = context.modelConfiguration.property.name.special
    const updateStrategy = context.getUpdateStrategy()

    for (const type of Object.keys(
        specialNames.constraint
    ) as Array<keyof SpecialPropertyNames['constraint']>) {
        const constraintName = specialNames.constraint[type]

        if (Object.prototype.hasOwnProperty.call(model, constraintName)) {
            const constraints = model[constraintName] as Array<Constraint>
            for (const constraint of ([] as Array<Constraint>).concat(
                constraints
            )) {
                type Scope = CommonScope<
                    ObjectType,
                    PropertyValue,
                    AttachmentType,
                    AdditionalDefinition,
                    AdditionalPropertiesType
                >

                let result: (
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
                        constraint.evaluation,
                        constraintName ===
                        specialNames.constraint.expression,
                        {
                            checkPropertyContent,

                            model,
                            modelName,
                            type: constraintName,

                            newDocument: localNewDocument,
                            oldDocument: localOldDocument,

                            parentNames,
                            pathDescription,

                            updateStrategy,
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
                            `Compilation: Hook "${constraintName}" has ` +
                            `invalid code "${error.code}": ` +
                            `"${error.message ?? 'unknown'}"` +
                            `${pathDescription}.`
                        )

                    if (((error: unknown): error is EvaluationError =>
                        Object.prototype.hasOwnProperty.call(
                            error, 'runtime'
                        )
                    )(error))
                        throwError(
                            `Runtime: Hook "${constraintName}" ` +
                            `has thrown an error with code ` +
                            `"${error.code}": ` +
                            `"${error.message ?? 'unknown'}"` +
                            `${pathDescription}.`
                        )

                    if (!Object.prototype.hasOwnProperty.call(
                        error, 'empty'
                    ))
                        throw error
                }

                if (result && !result.result) {
                    const errorName =
                        constraintName.replace(/^[^a-zA-Z]+/, '')

                    throwError(
                        errorName.charAt(0).toUpperCase() +
                        `${errorName.substring(1)}: ` +
                        (
                            constraint.description ?
                                /*
                                    eslint-disable
                                    @typescript-eslint/no-implied-eval,
                                    @typescript-eslint/no-unsafe-call
                                */
                                new Function(
                                    ...Object.keys(result.scope),
                                    'return ' +
                                    constraint.description.trim()
                                )(...Object.values(result.scope) as
                                    Array<unknown>
                                ) as string :
                                `Model "${modelName}" should satisfy ` +
                                `constraint "${result.code}" (given ` +
                                `"${serialize(localNewDocument)}")` +
                                `${pathDescription}.`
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
    }
}
