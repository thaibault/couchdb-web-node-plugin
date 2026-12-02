// -*- coding: utf-8 -*-
/** @module databaseHelperParts/document/hooks */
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
    Attachment, CommonScope, EvaluationError, PartialFullDocument
} from '../../type'

import type {DocumentContext, PropertyValueOf} from '../context'
import {throwError} from '../environment'
import {checkModelType} from '../modelType'
// endregion
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
/**
 * Runs the document's create (only if there is no old document) or update
 * hooks of its model. Their (defined) results replace the checked document.
 * @param context - Document context of the currently checked document.
 * @param operation - Indicates whether to run "create" or "update" hooks.
 * @returns The new model name if a hook changed the type of a top-level
 * document (the document has to be checked against that model instead) or
 * "undefined" otherwise.
 */
export const runDocumentHooks = <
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
        operation: 'create' | 'update'
    ): string | undefined => {
    type PartialFullDocumentType = PartialFullDocument<
        ObjectType, AdditionalPropertiesType
    >

    const {
        checkPropertyContent,
        evaluate,
        ignoreIfNoOldDocument,
        model,
        modelName,
        modelTypeContext,
        oldDocument,
        parentNames,
        pathDescription,
        setDocumentEnvironment,
        setNewDocument
    } = context
    const specialNames = context.modelConfiguration.property.name.special
    const typeName = specialNames.type

    if (operation === 'create' && oldDocument)
        return

    for (const type of [
        specialNames[operation].execution, specialNames[operation].expression
    ])
        if (Object.prototype.hasOwnProperty.call(model, type)) {
            let result: null | PartialFullDocumentType | undefined
            try {
                result = evaluate<
                    null | PartialFullDocumentType | undefined,
                    CommonScope<
                        ObjectType,
                        PropertyValueOf<
                            ObjectType,
                            AttachmentType,
                            AdditionalPropertiesType
                        >,
                        AttachmentType,
                        AdditionalDefinition,
                        AdditionalPropertiesType
                    >
                >(
                    model[type as '_createExpression' | '_updateExpression'],
                    type.endsWith('Expression'),
                    {
                        checkPropertyContent,

                        model,
                        modelName,
                        type,

                        newDocument: context.newDocument,
                        oldDocument,

                        parentNames,
                        pathDescription,

                        updateStrategy: context.getUpdateStrategy(),
                        ignoreIfNoOldDocument
                    }
                ).result
            } catch (error) {
                if (((error: unknown): error is EvaluationError =>
                    Object.prototype.hasOwnProperty.call(error, 'compilation')
                )(error))
                    throwError(
                        `Compilation: Hook "${type}" has invalid code ` +
                        `"${error.code}" for document "${modelName}": ` +
                        `"${error.message ?? 'unknown'}"${pathDescription}.`
                    )

                if (((error: unknown): error is EvaluationError =>
                    Object.prototype.hasOwnProperty.call(error, 'runtime')
                )(error))
                    throwError(
                        `Runtime: Hook "${type}" has throw an error with ` +
                        `code "${error.code}" for document "${modelName}": ` +
                        `"${error.message ?? 'unknown'}"${pathDescription}.`
                    )

                if (!Object.prototype.hasOwnProperty.call(error, 'empty'))
                    throw error
            }

            if (![null, undefined].includes(result as null))
                setNewDocument(result as PartialFullDocumentType)

            if (parentNames.length === 0) {
                const newDocument = context.newDocument

                checkModelType(newDocument, oldDocument, modelTypeContext)

                setDocumentEnvironment(newDocument)

                if (newDocument[typeName] !== modelName)
                    return newDocument[typeName] as string
            }
        }
}
