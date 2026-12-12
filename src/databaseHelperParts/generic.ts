// -*- coding: utf-8 -*-
/** @module databaseHelperParts/generic */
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
    CompilationErrorData,
    DateRepresentationType,
    EmptyEvaluationErrorData,
    Evaluate,
    FileDefinition,
    FullAttachment,
    PartialFullDocument,
    RuntimeErrorData,
    SpecialPropertyNames,
    StubAttachment
} from '../type'

import {throwError} from './environment'
// endregion
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
// region context free helpers
/**
 * Trims given value if it is a string.
 * @param value - Value to trim.
 * @returns Trimmed string or an empty string for non string values.
 */
export const determineTrimmedString = (value?: null | string): string => {
    if (typeof value === 'string')
        return value.trim()

    return ''
}
/**
 * Checks whether given attachment has the same content as given stored one:
 * Same content type and same data or same digest. An attachment without data
 * and digest refers to the stored attachment.
 * @param attachment - Given attachment.
 * @param oldAttachment - Stored attachment.
 * @returns A boolean indicating whether both attachments are the same.
 */
export const isSameAttachment = (
    attachment: Attachment, oldAttachment: Attachment
): boolean => {
    const data = (attachment as Partial<FullAttachment>).data
    const digest = (attachment as Partial<StubAttachment>).digest

    return attachment.content_type === oldAttachment.content_type &&
        (
            data !== undefined &&
            data === (oldAttachment as Partial<FullAttachment>).data ||
            digest !== undefined &&
            digest === (oldAttachment as Partial<StubAttachment>).digest ||
            // NOTE: Without data it can only refer to the stored one.
            data === undefined && digest === undefined
        )
}
/**
 * Checks whether given file name matches given file type's specified name
 * or name pattern (or the type name if no file name is specified).
 * @param typeName - Name of the file type.
 * @param fileName - File name to check.
 * @param fileType - File type definition.
 * @returns A boolean indicating whether given file name matches.
 */
export const fileNameMatchesModelType = <
    AttachmentType extends Attachment = Attachment,
    AdditionalDefinition extends object = Mapping<unknown>
>(
        typeName: string,
        fileName: string,
        fileType: FileDefinition<AttachmentType, AdditionalDefinition>
    ): boolean => {
    if (fileType.fileName) {
        if (fileType.fileName.value)
            return fileType.fileName.value === fileName

        if (fileType.fileName.pattern)
            return ([] as Array<RegExp | string>)
                .concat(fileType.fileName.pattern)
                .some((pattern) => new RegExp(pattern).test(fileName))
    }

    return typeName === fileName
}
/**
 * Converts given seconds based timestamp or date string into a date object.
 * @param value - Timestamp in seconds or date string.
 * @returns Corresponding date.
 */
export const getDateTime = (value: number | string): Date =>
    typeof value === 'number' ? new Date(value * 1000) : new Date(value)
/**
 * Normalizes given date representation into a seconds based UTC timestamp or
 * an ISO 8601 string.
 * @param value - Date representation to normalize.
 * @param saveDateTimeAsNumber - Indicates whether to return a seconds based
 * timestamp instead of an ISO 8601 string.
 * @returns Normalized date time value.
 */
export const normalizeDateTime = (
    value: DateRepresentationType, saveDateTimeAsNumber: boolean
): null | number | string => {
    if (saveDateTimeAsNumber) {
        if (value !== null && typeof value !== 'number') {
            value = new Date(value)
            value =
                Date.UTC(
                    value.getUTCFullYear(),
                    value.getUTCMonth(),
                    value.getUTCDate(),
                    value.getUTCHours(),
                    value.getUTCMinutes(),
                    value.getUTCSeconds(),
                    value.getUTCMilliseconds()
                ) /
                1000
        }
    } else if (value !== null) {
        value = new Date(
            typeof value === 'number' && !isNaN(value) ? value * 1000 : value
        )
        try {
            // Use ISO 8601 format to save date as string.
            value = value.toISOString()
        } catch {
            // Ignore exception.
        }
    }

    return value as null | number | string
}
/**
 * Compiles and runs given expression or code with given basic scope extended
 * by given scope. Throws "compilation", "runtime" or "empty" errors.
 * @param basicScope - Scope every expression gets.
 * @param serialize - Serializer to represent errors with.
 * @param givenExpression - Expression or code to evaluate.
 * @param isEvaluation - Indicates whether given code is an expression whose
 * value should be returned.
 * @param givenScope - Additional scope to provide.
 * @returns Object holding the evaluated code, its result and the used scope.
 */
export const evaluate = <Type, Scope, BasicScopeType extends object>(
    basicScope: BasicScopeType,
    serialize: (value: unknown) => string,
    givenExpression?: null | string,
    isEvaluation = false,
    givenScope = {} as Scope
): {
    code: string
    result: Type | undefined
    scope: BasicScopeType & {code: string} & Scope
} => {
    type CurrentScope =
        BasicScopeType & {code: string} & Scope & {scope: CurrentScope}
    const scope = {...basicScope, code: '', ...givenScope} as CurrentScope
    scope.scope = scope

    const expression = determineTrimmedString(givenExpression)
    if (expression) {
        const code = (isEvaluation ? 'return ' : '') + expression
        // region determine scope
        scope.code = code
        const scopeNames: Array<string> = Object.keys(scope)
        // endregion
        // region compile
        let templateFunction:(
            Evaluate<Type | undefined, Array<unknown>> | undefined
        )

        try {
            /* eslint-disable @typescript-eslint/no-implied-eval */
            templateFunction = new Function(...scopeNames, code) as
                Evaluate<Type | undefined, Array<unknown>>
            /* eslint-enable @typescript-eslint/no-implied-eval */
        } catch (error) {
            throwError<CompilationErrorData<CurrentScope>>(
                serialize(error), 'compilation', {code, error, scope}
            )
        }
        // endregion
        // region run
        const result: {
            code: string
            result: Type | undefined
            scope: CurrentScope
        } = {code, result: undefined, scope}

        try {
            // @ts-expect-error "templateFunction" can be not defined.
            result.result = templateFunction(
                ...scopeNames.map((name: string): unknown =>
                    scope[name as keyof typeof scope]
                )
            )
        } catch (error) {
            throwError<RuntimeErrorData<CurrentScope>>(
                serialize(error),
                'runtime',
                {code, error: error as Error, scope}
            )
        }

        return result
        // endregion
    }

    throwError<EmptyEvaluationErrorData>(
        'No expression to evaluate provided.', 'empty'
    )

    return {code: scope.code, result: undefined, scope}
}
// endregion
// region document bound helpers
export interface GenericHelperContext<
    ObjectType extends object,
    AdditionalPropertiesType
> {
    newDocument: PartialFullDocument<ObjectType, AdditionalPropertiesType>
    originalNewDocument: PartialFullDocument<
        ObjectType, AdditionalPropertiesType
    >
    oldDocument: null | PartialFullDocument<
        ObjectType, AdditionalPropertiesType
    >
    serializeData: (value: unknown) => string
    specialNames: SpecialPropertyNames
}
/**
 * Creates helpers which default to the documents of the current validation.
 * @param context - Documents and environment of the current validation.
 * @param context.newDocument - Updated document.
 * @param context.originalNewDocument - Untouched copy of the updated
 * document.
 * @param context.oldDocument - Previous version of the document.
 * @param context.serializeData - JSON serializer.
 * @param context.specialNames - Special property names configuration.
 * @returns Mapping of helper functions.
 */
export const createGenericHelpers = <
    ObjectType extends object = object,
    AttachmentType extends Attachment = Attachment,
    AdditionalPropertiesType = unknown
>({
        newDocument,
        originalNewDocument,
        oldDocument,
        serializeData,
        specialNames
    }: GenericHelperContext<ObjectType, AdditionalPropertiesType>) => {
    type Attachments = Mapping<AttachmentType | null>
    type PartialFullDocumentType = PartialFullDocument<
        ObjectType, AdditionalPropertiesType
    >

    /**
     * Determines the first attachment name starting with given prefix (or the
     * first attachment name at all if no prefix is given).
     * @param prefix - File name prefix to search for.
     * @param attachments - Attachments to search in, defaults to given
     * document's attachments.
     * @param document - Document to take attachments from.
     * @returns Determined file name or "null" if none matches.
     */
    const getFileNameByPrefix = (
        prefix?: string, attachments?: Attachments, document = newDocument
    ): null | string => {
        if (!attachments)
            attachments = document[specialNames.attachment] as Attachments

        if (prefix) {
            for (const name of Object.keys(attachments))
                if (name.startsWith(prefix))
                    return name
        } else {
            const keys: Array<string> = Object.keys(attachments)
            if (keys.length)
                return keys[0]
        }

        return null
    }

    return {
        /**
         * Checks whether an attachment starting with given prefix exists with
         * data or as stub.
         * @param namePrefix - File name prefix to search for.
         * @param document - Document to check.
         * @returns A boolean indicating whether such an attachment exists.
         */
        attachmentWithPrefixExists: (
            namePrefix: string, document = newDocument
        ): boolean => {
            if (Object.prototype.hasOwnProperty.call(
                document, specialNames.attachment
            )) {
                const attachments =
                    document[specialNames.attachment] as Attachments
                const name: null | string =
                    getFileNameByPrefix(namePrefix, attachments)

                if (name) {
                    const attachment = attachments[name]

                    return (
                        Object.prototype.hasOwnProperty.call(
                            attachment, 'stub'
                        ) &&
                        (attachment as Partial<StubAttachment>).stub ||
                        Object.prototype.hasOwnProperty.call(
                            attachment, 'data'
                        ) &&
                        ![null, undefined].includes(
                            (attachment as FullAttachment).data as
                                unknown as null
                        )
                    )
                }
            }

            return false
        },
        getFileNameByPrefix,
        /**
         * Determines given property's value from the new document falling
         * back to the old one.
         * @param name - Property name.
         * @param localNewDocument - New document, defaults to the original
         * new document.
         * @param localOldDocument - Old document.
         * @returns Determined value or "null" if neither document has the
         * property.
         */
        getEffectiveValue: (
            name: string,
            localNewDocument: PartialFullDocumentType = originalNewDocument,
            localOldDocument: null | PartialFullDocumentType = oldDocument
        ) =>
            Object.prototype.hasOwnProperty.call(localNewDocument, name) ?
                localNewDocument[name] :
                (
                    localOldDocument &&
                    Object.prototype.hasOwnProperty.call(
                        localOldDocument, name
                    )
                ) ?
                    localOldDocument[name] :
                    null,
        /**
         * Checks whether given property exists with a value other than "null"
         * or "undefined".
         * @param name - Property name.
         * @param document - Document to check.
         * @returns A boolean indicating whether the property value is defined.
         */
        isDefinedPropertyValue: (
            name: keyof ObjectType,
            document: PartialFullDocumentType = newDocument
        ) =>
            Object.prototype.hasOwnProperty.call(document, name) &&
            ![null, undefined].includes(document[name] as null),
        /**
         * Serializes given value, errors are converted into their string
         * representation.
         * @param value - Value to serialize.
         * @returns Serialized value.
         */
        serialize: (value: unknown): string =>
            value instanceof Error ? String(value) : serializeData(value)
    }
}
// endregion
