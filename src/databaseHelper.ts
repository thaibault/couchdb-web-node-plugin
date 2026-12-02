// -*- coding: utf-8 -*-
/** @module databaseHelper */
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
import type {FirstParameter, Mapping, Primitive, ValueOf} from 'clientnode'

import type {
    ModelRolesMapping,
    Attachment,
    BaseModel,
    BaseModelConfiguration,
    BasePropertyDefinition,
    BasicScope,
    CheckedDocumentResult,
    CheckedPropertyResult,
    CommonScope,
    CompilationErrorData,
    Constraint,
    ConstraintKey,
    DatabaseError,
    DateRepresentationType,
    Document,
    DocumentContent,
    EmptyEvaluationErrorData,
    Evaluate,
    EvaluationError,
    EvaluationErrorData,
    EvaluationResult,
    FileDefinition,
    FullAttachment,
    Model,
    Models,
    NormalizedAttachmentRoles,
    NormalizedModelRoles,
    NormalizedRoles,
    PartialFullDocument,
    PropertyScope,
    PropertyDefinition,
    RuntimeErrorData,
    SecuritySettings,
    SelectionOption,
    SpecialPropertyNames,
    StubAttachment,
    TypeDefinition,
    UpdateStrategy,
    UserContext, Type
} from './type'

import {Logger} from 'clientnode'

import packageConfiguration from '../package.json' with {type: 'json'}
// endregion
/**
 * WebNode plugin interface with all provided hooks.
 */
export const log = new Logger({name: 'web-node.couchdb.database'})
/**
 * Authorizes given document update against given mapping of allowed roles for
 * writing into corresponding model instances.
 * @param newDocument - Updated document.
 * @param oldDocument - If an existing document should be updated its given
 * here.
 * @param userContext - Contains meta information about currently acting user.
 * @param securitySettings - Database security settings.
 * @param modelRolesMapping - Allowed roles for given models.
 * @param read - Indicates whether a read or write of given document should be
 * authorized or not.
 * @param specialNames - Special names configuration.
 * @param contextPath - Path of properties leading to current document.
 * @param parentRoles - Roles of parent object when called recursively.
 * @param toJSON - JSON stringifier.
 * @param fromJSON - JSON parser.
 * @returns Throws an exception if authorization is not accepted and "true"
 * otherwise.
 */
export const authorize = (
    newDocument: Partial<Document>,
    oldDocument: null | Partial<Document> = null,
    userContext: Partial<UserContext> = {},
    securitySettings: Partial<SecuritySettings> = {
        admins: {names: [], roles: []}, members: {names: [], roles: []}
    },
    modelRolesMapping?: ModelRolesMapping,
    read = false,
    specialNames =
        packageConfiguration.webNode.couchdb.model.property.name.special as
            SpecialPropertyNames,
    contextPath: Array<string> = [],
    parentRoles: Array<string> = [],
    toJSON?: (value: unknown) => string,
    fromJSON?: (value: string) => unknown
): true => {
    // region ensure needed environment
    /**
     * Throws a database error object of given type.
     * @param message - Error message.
     * @param type - Error type.
     * @param additionalErrorData - Additional data to add to the error object.
     */
    const throwError = <DataType = Mapping<unknown>>(
        message: string,
        type = 'forbidden',
        additionalErrorData: Partial<DataType> = {}
    ): never => {
        /*
            eslint-disable no-throw-literal,@typescript-eslint/only-throw-error
        */
        throw {
            [type]: message,
            error: type,
            message,
            name: type,
            ...additionalErrorData
        }
        /*
            eslint-enable no-throw-literal,@typescript-eslint/only-throw-error
        */
    }
    /// region json parser and serializer determination
    let serializeData: (value: unknown) => string
    if (toJSON)
        serializeData = toJSON
    else if (
        typeof JSON !== 'undefined' &&
        Object.prototype.hasOwnProperty.call(JSON, 'stringify')
    )
        serializeData =
            (object: unknown): string => JSON.stringify(object, null, 4)
    else
        throwError('Needed json serializer is not available.')

    let parseJSON: (value: string) => unknown
    if (fromJSON)
        parseJSON = fromJSON
    else if (
        typeof JSON !== 'undefined' &&
        Object.prototype.hasOwnProperty.call(JSON, 'parse')
    )
        parseJSON = (object: string): unknown => JSON.parse(object)
    else
        throwError('Needed json parser is not available.')
    /// endregion

    /**
     * Deep copies given data via json serialization and parsing.
     * @param data - Data to copy.
     * @returns Copied data.
     */
    const deepCopy =
        <Type>(data: Type): Type => parseJSON(serializeData(data)) as Type

    const {
        id: idPropertyName,
        type: typePropertyName,
        attachment: attachmentsPropertyName,
        designDocumentNamePrefix,
        deleted: deletedPropertyName
    } = specialNames

    const modelType: string | undefined =
        newDocument[typePropertyName] as string | undefined ??
        (oldDocument && oldDocument[typePropertyName]) as string
    // endregion
    /*
        NOTE: Special documents and change sequences are not checked further
        since there is no specified model.
        If no special document given but missing type property further
        validation will complain.
    */
    if (!modelType)
        return true

    const operationType = read ? 'read': 'write'

    const baseRoles: NormalizedModelRoles = {
        properties: {},
        read: ['_admin', 'readonlyadmin'],
        write: ['_admin']
    }
    // A "readonlymember" is allowed to read all but design documents.
    if (!(
        Object.prototype.hasOwnProperty.call(newDocument, idPropertyName) &&
        (newDocument[idPropertyName] as string).startsWith(
            designDocumentNamePrefix
        ) &&
        !baseRoles.read.includes('readonlymember')
    ))
        baseRoles.read.push('readonlymember')

    if (!('name' in userContext))
        userContext.name = '"unknown"'

    let userRolesDescription: string
    let relevantRoles: Array<string> = []
    let relatedContextPathDescription =
        `You are trying to ${operationType} object of type "${modelType}".`

    if (userContext.roles?.length) {
        let modelRoles: NormalizedModelRoles = deepCopy(baseRoles)

        const userRoles = userContext.roles
        // region determine model specific roles
        let relevantModelRoles: Array<string> = modelRoles[operationType]
        if (
            modelRolesMapping &&
            modelType &&
            Object.prototype.hasOwnProperty.call(modelRolesMapping, modelType)
        ) {
            /**
             * Adds the basic read and write roles to given roles.
             * @param roles - Roles to extend in place.
             * @returns Given extended roles.
             */
            const extendWithBasicRoles = <T extends NormalizedRoles>(
                roles: T
            ): T => {
                for (const operation of ['read', 'write'] as const)
                    roles[operation] =
                        roles[operation].concat(baseRoles[operation])

                return roles
            }

            modelRoles = extendWithBasicRoles(deepCopy(
                modelRolesMapping[modelType]
            ))

            if (modelRoles.attachments)
                for (const roles of Object.values(
                    modelRoles.attachments
                ))
                    extendWithBasicRoles(roles)
            for (const roles of Object.values(modelRoles.properties))
                extendWithBasicRoles(roles)

            relevantModelRoles = modelRoles[operationType]
        } else if (parentRoles.length)
            relevantModelRoles = parentRoles
        // endregion
        /**
         * Stores given roles as relevant ones (in "relevantRoles") and checks
         * whether the current user has one of them.
         * @param roles - Roles to check.
         * @returns A boolean indicating whether the user is authorized.
         */
        const checkRoles = (roles: Array<string>): boolean => {
            relevantRoles = roles

            for (const userRole of userRoles)
                if (relevantRoles.includes(userRole))
                    return true

            return false
        }
        /**
         * Determines the roles relevant for given property and checks whether
         * the current user has one of them.
         * @param name - Property name.
         * @param propertyRoles - Property specific roles.
         * @returns A boolean indicating whether the user is authorized.
         */
        const checkProperty = (
            name: string, propertyRoles: Mapping<NormalizedRoles> = {}
        ): boolean =>
            checkRoles(
                Object.prototype.hasOwnProperty.call(propertyRoles, name) ?
                    propertyRoles[name][operationType] :
                    relevantModelRoles
            )
        /**
         * Determines the roles relevant for given file (by the attachment type
         * whose file name or file name patterns match) and checks whether the
         * current user has one of them.
         * @param fileName - Name of the file.
         * @param attachmentRoles - Attachment type specific roles.
         * @returns A boolean indicating whether the user is authorized.
         */
        const checkAttachment = (
            fileName: string,
            attachmentRoles: Mapping<NormalizedAttachmentRoles> = {}
        ): boolean => {
            for (const [type, roles] of Object.entries(attachmentRoles))
                if (
                    typeof roles.fileName === 'string' ?
                        roles.fileName === fileName :
                        roles.fileNamePatterns ?
                            roles.fileNamePatterns.some((pattern) =>
                                new RegExp(pattern).test(fileName)
                            ) :
                            type === fileName
                )
                    return checkRoles(roles[operationType])

            return checkRoles(relevantModelRoles)
        }

        const documentToAnalyze = newDocument[deletedPropertyName] ?
            oldDocument ?? {} :
            newDocument
        let authorized = true
        for (const [name, value] of Object.entries(documentToAnalyze)) {
            const localContextPath = contextPath.concat(name)
            relatedContextPathDescription =
                `You are trying to ${operationType} property ` +
                `"${localContextPath.join('.')}" of object having type ` +
                `"${modelType}".`
            authorized = false

            if (name === attachmentsPropertyName) {
                authorized = true
                for (const fileDescription of Object.keys(value as object)) {
                    const contextPath =
                        localContextPath.concat(fileDescription)
                    relatedContextPathDescription =
                        `You are trying to ${operationType} file on ` +
                        `property "${contextPath.join('.')}" of object ` +
                        `having type "${modelType}".`

                    authorized = checkAttachment(
                        fileDescription, modelRoles.attachments
                    )
                    if (!authorized)
                        break
                }
            } else if (checkProperty(name, modelRoles.properties)) {
                if (
                    value !== null &&
                    typeof value === 'object' &&
                    Object.prototype.hasOwnProperty.call(
                        value, typePropertyName
                    )
                )
                    authorize(
                        value as Partial<Document>,
                        (
                            oldDocument &&
                            oldDocument[name] as null | Partial<Document> ||
                            null
                        ),
                        userContext,
                        securitySettings,
                        modelRolesMapping,
                        read,
                        specialNames,
                        localContextPath,
                        Object.prototype.hasOwnProperty.call(
                            modelRoles.properties, name
                        ) ?
                            modelRoles.properties[name][operationType] :
                            relevantModelRoles
                    )
                authorized = true
            }

            if (!authorized)
                break
        }

        if (authorized)
            return true

        userRolesDescription =
            `Current user "${userContext.name ?? 'unknown'}" owns the ` +
            `following roles: "${userContext.roles.join('", "')}"`
        //
    } else
        userRolesDescription =
            `Current user "${userContext.name ?? 'unknown'}" doesn't own ` +
            'any role'

    const message =
        relatedContextPathDescription +
        ' Only users with a least one of these roles are allowed to ' +
        `perform requested ${operationType} action: "` +
        ([] as Array<string>)
            .concat(relevantRoles)
            .join('", "') +
        `". ${userRolesDescription}.`

    /* eslint-disable @typescript-eslint/only-throw-error,no-throw-literal */
    throw {
        unauthorized: message,

        error: 'unauthorized',
        message,
        name: 'unauthorized'
    }
    /* eslint-enable @typescript-eslint/only-throw-error,no-throw-literal */
}
/**
 * Represents a design document validation function for given model
 * specification.
 * @param newDocument - Updated document.
 * @param oldDocument - If an existing document should be updated its given
 * here.
 * @param userContext - Contains meta information about currently acting user.
 * @param securitySettings - Database security settings.
 * @param modelConfiguration - Model configuration object.
 * @param models - Models specification object.
 * @param checkPublicModelType - Indicates whether to public model types only.
 * @param toJSON - JSON stringifier.
 * @param fromJSON - JSON parser.
 * @returns Modified given new document.
 */
export const validateDocumentUpdate = <
    ObjectType extends object = object,
    AttachmentType extends Attachment = Attachment,
    AdditionalDefinition extends object = Mapping<unknown>,
    AdditionalPropertiesType = unknown
>(
        newDocument: PartialFullDocument<ObjectType, AdditionalPropertiesType>,
        oldDocument:(
            null | PartialFullDocument<ObjectType, AdditionalPropertiesType>
        ),
        userContext: Partial<UserContext>,
        securitySettings: Partial<SecuritySettings>,
        modelConfiguration: BaseModelConfiguration<
            ObjectType, AdditionalDefinition
        >,
        models: Models<
            ObjectType,
            AttachmentType,
            AdditionalDefinition,
            AdditionalPropertiesType
        > = {},
        checkPublicModelType = true,
        toJSON?: (value: unknown) => string,
        fromJSON?: (value: string) => unknown
    ): PartialFullDocument<ObjectType, AdditionalPropertiesType> => {
    void log.debug(`Got new document`, newDocument, 'to update', oldDocument)

    type Attachments = Mapping<AttachmentType | null>

    type PartialFullDocumentType = PartialFullDocument<
        ObjectType, AdditionalPropertiesType
    >

    type PropertyName = keyof PartialFullDocumentType
    type PropertyValue =
        AdditionalPropertiesType | AttachmentType | ValueOf<ObjectType> | null

    type BaseModelType = BaseModel<
        AttachmentType, AdditionalDefinition, AdditionalPropertiesType
    >
    type ModelType = Model<
        ObjectType,
        AttachmentType,
        AdditionalDefinition,
        AdditionalPropertiesType
    >

    // region ensure needed environment
    /**
     * Throws a database error object of given type.
     * @param message - Error message.
     * @param type - Error type.
     * @param additionalErrorData - Additional data to add to the error object.
     */
    const throwError = <DataType = Mapping<unknown>>(
        message: string,
        type = 'forbidden',
        additionalErrorData: Partial<DataType> = {}
    ): never => {
        /*
            eslint-disable no-throw-literal,@typescript-eslint/only-throw-error
        */
        throw {
            [type]: message,
            error: type,
            message,
            name: type,
            ...additionalErrorData
        }
        /*
            eslint-enable no-throw-literal,@typescript-eslint/only-throw-error
        */
    }

    const now = new Date()
    const nowUTCTimestamp: number = Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        now.getUTCHours(),
        now.getUTCMinutes(),
        now.getUTCSeconds(),
        now.getUTCMilliseconds()
    ) / 1000
    const saveDateTimeAsNumber =
        !modelConfiguration.dateTimeFormat.startsWith('iso')

    const specialNames = modelConfiguration.property.name.special
    const {id: idName, revision: revisionName, type: typeName} =
        specialNames

    if (oldDocument && oldDocument[typeName] && !newDocument[typeName])
        newDocument[typeName] = oldDocument[typeName]

    let id = ''
    let revision = ''
    /**
     * Updates the current "id" and "revision" from the new document.
     */
    const setDocumentEnvironment = () => {
        id = Object.prototype.hasOwnProperty.call(newDocument, idName) ?
            newDocument[idName] as string :
            ''
        revision = Object.prototype.hasOwnProperty.call(
            newDocument, revisionName
        ) ?
            newDocument[revisionName] as string :
            ''
    }
    setDocumentEnvironment()

    /*
        NOTE: Needed to be able to validate user documents.

        if (
            newDocument.hasOwnProperty('type') &&
            newDocument.type === 'user' &&
            id.startsWith('org.couchdb.user:')
        )
            return newDocument
    */
    if (
        Object.prototype.hasOwnProperty.call(
            securitySettings,
            modelConfiguration.property.name.validatedDocumentsCache
        ) &&
        (
            securitySettings[
                modelConfiguration.property.name.validatedDocumentsCache as
                    keyof SecuritySettings
            ] as unknown as Set<string>
        ).has(`${id}-${revision}`)
    ) {
        (
            securitySettings[
                modelConfiguration.property.name.validatedDocumentsCache as
                    keyof SecuritySettings
            ] as unknown as Set<string>
        ).delete(`${id}-${revision}`)

        return newDocument
    }

    if (['0-latest', '0-upsert'].includes(revision))
        if (
            oldDocument &&
            Object.prototype.hasOwnProperty.call(oldDocument, revisionName)
        )
            revision =
                newDocument[revisionName] =
                oldDocument[revisionName] as string
        else if (revision === '0-latest')
            throwError('Revision: No old document available to update.')
        else
            delete (newDocument as Partial<Document>)[revisionName]

    /// region collect old model types to migrate.
    const oldModelMapping: Mapping = {}
    if (modelConfiguration.updateStrategy === 'migrate')
        for (const [name, model] of Object.entries(models))
            if (
                Object.prototype.hasOwnProperty.call(
                    model, specialNames.oldType
                ) &&
                model[specialNames.oldType]
            )
                for (const oldName of ([] as Array<string>).concat(
                    model[specialNames.oldType] as Array<string>
                ))
                    oldModelMapping[oldName] = name
    /// endregion

    /// region json parser and serializer determination
    let serializeData: (value: unknown) => string
    if (toJSON)
        serializeData = toJSON
    else if (
        typeof JSON !== 'undefined' &&
        Object.prototype.hasOwnProperty.call(JSON, 'stringify')
    )
        serializeData =
            (object: unknown): string => JSON.stringify(object, null, 4)
    else
        throwError('Needed json serializer is not available.')

    let parseJSON: (value: string) => unknown
    if (fromJSON)
        parseJSON = fromJSON
    else if (
        typeof JSON !== 'undefined' &&
        Object.prototype.hasOwnProperty.call(JSON, 'parse')
    )
        parseJSON = (object: string): unknown => JSON.parse(object)
    else
        throwError('Needed json parser is not available.')
    /// endregion
    // endregion

    const specialPropertyNames = [
        specialNames.additional,

        specialNames.role,

        specialNames.constraint.execution,
        specialNames.constraint.expression,

        specialNames.create.execution,
        specialNames.create.expression,

        specialNames.extend,

        specialNames.maximumAggregatedSize,
        specialNames.minimumAggregatedSize,

        specialNames.oldType,

        specialNames.update.execution,
        specialNames.update.expression,

        specialNames.updateStrategy,
        specialNames.ignoreIfNoOldDocument
    ]
    // region functions
    /// region generic functions
    /**
     * Deep copies given data via json serialization and parsing.
     * @param data - Data to copy.
     * @returns Copied data.
     */
    const deepCopy =
        <Type>(data: Type): Type => parseJSON(serializeData(data)) as Type

    const originalNewDocument = deepCopy(newDocument)

    /**
     * Trims given value if it is a string.
     * @param value - Value to trim.
     * @returns Trimmed string or an empty string for non string values.
     */
    const determineTrimmedString = (value?: null | string): string => {
        if (typeof value === 'string')
            return value.trim()

        return ''
    }

    /**
     * Compiles and runs given expression or code with the basic scope extended
     * by given scope. Throws "compilation", "runtime" or "empty" errors.
     * @param givenExpression - Expression or code to evaluate.
     * @param isEvaluation - Indicates whether given code is an expression
     * whose value should be returned.
     * @param givenScope - Additional scope to provide.
     * @returns Object holding the evaluated code, its result and the used
     * scope.
     */
    const evaluate = <Type, Scope>(
        givenExpression?: null | string,
        isEvaluation = false,
        givenScope = {} as Scope
    ): EvaluationResult<
        ObjectType,
        Type | undefined,
        PropertyName,
        AttachmentType,
        AdditionalDefinition,
        AdditionalPropertiesType,
        typeof BASIC_SCOPE &
        {code: string} &
        Scope
    > => {
        type CurrentScope =
            typeof BASIC_SCOPE & {code: string} & Scope & {scope: CurrentScope}
        const scope = {...BASIC_SCOPE, code: '', ...givenScope} as CurrentScope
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
                    serialize(error),
                    'compilation',
                    {code, error, scope}
                )
            }
            // endregion
            // region run
            const result: EvaluationResult<
                ObjectType,
                Type | undefined,
                PropertyName,
                AttachmentType,
                AdditionalDefinition,
                AdditionalPropertiesType,
                CurrentScope
            > = {code, result: undefined, scope}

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

    /**
     * Checks whether given file name matches given file type's specified name
     * or name pattern (or the type name if no file name is specified).
     * @param typeName - Name of the file type.
     * @param fileName - File name to check.
     * @param fileType - File type definition.
     * @returns A boolean indicating whether given file name matches.
     */
    const fileNameMatchesModelType = (
        typeName: string,
        fileName: string,
        fileType: FileDefinition<
            AttachmentType, AdditionalDefinition
        >
    ): boolean => {
        if (fileType.fileName) {
            if (fileType.fileName.value)
                return fileType.fileName.value === fileName

            if (fileType.fileName.pattern)
                return ([] as Array<RegExp | string>)
                    .concat(fileType.fileName.pattern)
                    .some((pattern) =>
                        new RegExp(pattern).test(fileName)
                    )
        }

        return typeName === fileName
    }

    /**
     * Converts given seconds based timestamp or date string into a date
     * object.
     * @param value - Timestamp in seconds or date string.
     * @returns Corresponding date.
     */
    const getDateTime = (value: number | string) =>
        typeof value === 'number' ? new Date(value * 1000) : new Date(value)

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

    /**
     * Normalizes given date representation into a seconds based UTC timestamp
     * or an ISO 8601 string depending on the configured date time format.
     * @param value - Date representation to normalize.
     * @returns Normalized date time value.
     */
    const normalizeDateTime = (
        value: DateRepresentationType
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
                typeof value === 'number' && !isNaN(value) ?
                    value * 1000 :
                    value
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
     * Serializes given value, errors are converted into their string
     * representation.
     * @param value - Value to serialize.
     * @returns Serialized value.
     */
    const serialize = (value: unknown): string =>
        value instanceof Error ? String(value) : serializeData(value)
    /// endregion
    /**
     * Checks whether given property exists with a value other than "null" or
     * "undefined".
     * @param name - Property name.
     * @param document - Document to check.
     * @returns A boolean indicating whether the property value is defined.
     */
    const isDefinedPropertyValue = (
        name: keyof ObjectType, document: PartialFullDocumentType = newDocument
    ) =>
        Object.prototype.hasOwnProperty.call(document, name) &&
        ![null, undefined].includes(document[name] as null)

    /**
     * Determines given property's value from the new document falling back to
     * the old one.
     * @param name - Property name.
     * @param localNewDocument - New document, defaults to the original new
     * document.
     * @param localOldDocument - Old document.
     * @returns Determined value or "null" if neither document has the
     * property.
     */
    const getEffectiveValue = (
        name: string,
        localNewDocument: PartialFullDocumentType = originalNewDocument,
        localOldDocument: null | PartialFullDocumentType = oldDocument
    ) =>
        Object.prototype.hasOwnProperty.call(localNewDocument, name) ?
            localNewDocument[name] :
            (
                localOldDocument &&
                Object.prototype.hasOwnProperty.call(localOldDocument, name)
            ) ?
                localOldDocument[name] :
                null

    /**
     * Checks whether an attachment starting with given prefix exists with data
     * or as stub.
     * @param namePrefix - File name prefix to search for.
     * @param document - Document to check.
     * @returns A boolean indicating whether such an attachment exists.
     */
    const attachmentWithPrefixExists = (
        namePrefix: string, document = newDocument
    ): boolean => {
        if (Object.prototype.hasOwnProperty.call(
            document, specialNames.attachment
        )) {
            const attachments =
                document[specialNames.attachment] as Attachments
            const name: null | string = getFileNameByPrefix(namePrefix)

            if (name) {
                const attachment = attachments[name]

                return (
                    Object.prototype.hasOwnProperty.call(attachment, 'stub') &&
                    (attachment as Partial<StubAttachment>).stub ||
                    Object.prototype.hasOwnProperty.call(attachment, 'data') &&
                    ![null, undefined].includes(
                        (attachment as FullAttachment).data as unknown as null
                    )
                )
            }
        }

        return false
    }

    /**
     * Ensures given document has a public and specified model type. Takes over
     * the old document's type if allowed by the update strategy and maps old
     * model names to their new ones.
     * @param localNewDocument - Document to check.
     * @param localOldDocument - Previous version of the document.
     */
    const checkModelType = (
        localNewDocument: PartialFullDocumentType,
        localOldDocument: null | PartialFullDocumentType = null
    ) => {
        // region check for model type (optionally migrate them)
        if (!Object.prototype.hasOwnProperty.call(
            localNewDocument, typeName
        ))
            if (
                localOldDocument &&
                Object.prototype.hasOwnProperty.call(
                    localOldDocument, typeName
                ) &&
                ['fillUp', 'migrate'].includes(
                    modelConfiguration.updateStrategy
                )
            )
                localNewDocument[typeName] = localOldDocument[typeName]
            else
                throwError(
                    'Type: You have to specify a model type via property ' +
                    `"${typeName}".`
                )

        if (
            checkPublicModelType &&
            !(new RegExp(
                modelConfiguration.property.name.typePattern.public
            )).test(localNewDocument[typeName] as string)
        )
            throwError(
                'TypeName: You have to specify a model type which ' +
                'matches "' +
                modelConfiguration.property.name.typePattern.public +
                `" as public type (given "` +
                `${localNewDocument[typeName] as string}").`
            )

        if (!Object.prototype.hasOwnProperty.call(
            models, localNewDocument[typeName] as string
        ))
            if (Object.prototype.hasOwnProperty.call(
                oldModelMapping, localNewDocument[typeName] as string
            ))
                localNewDocument[typeName] =
                    oldModelMapping[localNewDocument[typeName] as string]
            else
                throwError(
                    'Model: Given model "' +
                    `${localNewDocument[typeName] as string}" is not ` +
                    `specified.`
                )
        // endregion
    }

    /**
     * Validates given (nested) document against given model specification and
     * applies all configured hooks.
     * @param localNewDocument - Document to check.
     * @param localOldDocument - Previous version of the document.
     * @param modelName - Name of the model to check against.
     * @param model - Model specification.
     * @param parentNames - Property names leading to given nested document.
     * @param updateStrategy - Update strategy to use.
     * @param ignoreIfNoOldDocument - Indicates whether the update should be
     * ignored if no old document exists.
     * @returns Object holding the checked document and the path of its first
     * change.
     */
    const checkDocument = (
        localNewDocument: PartialFullDocumentType = newDocument,
        localOldDocument: null | PartialFullDocumentType = null,
        modelName: string,
        model: ModelType,
        parentNames: Array<string> = [],
        updateStrategy: UpdateStrategy = modelConfiguration.updateStrategy,
        ignoreIfNoOldDocument = false
    ): CheckedDocumentResult<ObjectType, AdditionalPropertiesType> => {
        const pathDescription =
            parentNames.length ? ` in "${parentNames.join('" -> "')}"` : ''
        let changedPath: Array<string> = []


        if (Object.prototype.hasOwnProperty.call(
            model, specialNames.updateStrategy
        ))
            updateStrategy =
                model[specialNames.updateStrategy] as UpdateStrategy
        if (Object.prototype.hasOwnProperty.call(
            newDocument, specialNames.updateStrategy
        )) {
            updateStrategy =
                localNewDocument[specialNames.updateStrategy] as UpdateStrategy
            delete localNewDocument[specialNames.updateStrategy]
        }
        if (Object.prototype.hasOwnProperty.call(
            newDocument, specialNames.ignoreIfNoOldDocument
        )) {
            ignoreIfNoOldDocument =
                localNewDocument[specialNames.ignoreIfNoOldDocument] as boolean
            delete localNewDocument[specialNames.ignoreIfNoOldDocument]
        }

        if (ignoreIfNoOldDocument && !oldDocument)
            throwError(
                'NoChange: No old data given to an update request. ' +
                'A deletion might happened before due to a race condition. ' +
                'Update will be ignored.'
            )

        let additionalPropertyDefinition: (
            PropertyDefinition<
                AdditionalPropertiesType, AdditionalDefinition
            > |
            undefined
        ) = undefined
        if (
            Object.prototype.hasOwnProperty.call(
                model, specialNames.additional
            ) &&
            model[specialNames.additional]
        )
            additionalPropertyDefinition = model[specialNames.additional]
        // region document specific functions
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
                        newValue as DateRepresentationType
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
                        (selection as Array<Date | null | number | string>)
                            .map(normalizeDateTime)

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
         * @returns A boolean indicating whether the property is already fully
         * handled and needs no further checks.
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
            ): boolean => {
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

                        return true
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

                    return true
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
                        changedPath = parentNames.concat(
                            String(name), 'delete property'
                        )

                    return true
                } else
                    throwError(
                        `NotNull: Property "${String(name)}" should not be ` +
                        `"null"${pathDescription}.`
                    )
            // endregion
            return false
        }
        /// region create hook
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
        /// endregion
        /// region update hook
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
        /// endregion
        // endregion
        const specifiedPropertyNames = (
            Object.keys(model) as Array<keyof PartialFullDocumentType>
        )
            .filter((name) =>
                !specialPropertyNames.includes(name as keyof Type)
            ) as Array<keyof ObjectType>
        // region migrate old model specific property names
        if (updateStrategy === 'migrate')
            for (const name of specifiedPropertyNames)
                if (model[name].oldName)
                    for (const oldName of (
                        [] as Array<keyof ObjectType>
                    ).concat(
                        model[name].oldName as Array<keyof ObjectType>
                    ))
                        if (Object.prototype.hasOwnProperty.call(
                            localNewDocument, oldName
                        )) {
                            localNewDocument[name] = localNewDocument[oldName]
                            delete localNewDocument[oldName]
                        }
        // endregion
        // region run create document hook
        if (!localOldDocument)
            for (const type of [
                specialNames.create.execution, specialNames.create.expression
            ])
                if (Object.prototype.hasOwnProperty.call(model, type)) {
                    let result: null | PartialFullDocumentType | undefined
                    try {
                        result = evaluate<
                            null | PartialFullDocumentType | undefined,
                            CommonScope<
                                ObjectType,
                                PropertyValue,
                                AttachmentType,
                                AdditionalDefinition,
                                AdditionalPropertiesType
                            >
                        >(
                            model[type as '_createExpression'],
                            type.endsWith('Expression'),
                            {
                                checkPropertyContent,

                                model,
                                modelName,
                                type,

                                newDocument: localNewDocument,
                                oldDocument: localOldDocument,

                                parentNames,
                                pathDescription,

                                updateStrategy,
                                ignoreIfNoOldDocument
                            }
                        ).result
                    } catch (error) {
                        if (((error: unknown): error is EvaluationError =>
                            Object.prototype.hasOwnProperty.call(
                                error, 'compilation'
                            )
                        )(error))
                            throwError(
                                `Compilation: Hook "${type}" has invalid ` +
                                `code "${error.code}" for document "` +
                                `${modelName}": ` +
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
                                ` with code "${error.code}" for ` +
                                `document "${modelName}": ` +
                                `"${error.message ?? 'unknown'}"` +
                                `${pathDescription}.`
                            )

                        if (!Object.prototype.hasOwnProperty.call(
                            error, 'empty'
                        ))
                            throw error
                    }

                    if (![null, undefined].includes(result as null))
                        // @ts-expect-error Typescript cannot determine.
                        localNewDocument = result

                    if (parentNames.length === 0) {
                        checkModelType(localNewDocument, localOldDocument)

                        modelName = localNewDocument[typeName] as string

                        setDocumentEnvironment()
                    }
                }
        // endregion
        // region run update document hook
        for (const type of [
            specialNames.update.execution, specialNames.update.expression
        ])
            if (Object.prototype.hasOwnProperty.call(model, type)) {
                let result: null | PartialFullDocumentType | undefined
                try {
                    result = evaluate<
                        null | PartialFullDocumentType,
                        CommonScope<
                            ObjectType,
                            PropertyValue,
                            AttachmentType,
                            AdditionalDefinition,
                            AdditionalPropertiesType
                        >
                    >(
                        model[type as '_updateExpression'],
                        type.endsWith('Expression'),
                        {
                            checkPropertyContent,

                            model,
                            modelName,
                            type,

                            newDocument: localNewDocument,
                            oldDocument: localOldDocument,

                            parentNames,
                            pathDescription,

                            updateStrategy,
                            ignoreIfNoOldDocument
                        }
                    ).result
                } catch (error) {
                    if (((error: unknown): error is EvaluationError =>
                        Object.prototype.hasOwnProperty.call(
                            error, 'compilation'
                        )
                    )(error))
                        throwError(
                            `Compilation: Hook "${type}" has invalid ` +
                            `code "${error.code}" for document ` +
                            `"${modelName}": ` +
                            `"${error.message ?? 'unknown'}"` +
                            `${pathDescription}.`
                        )

                    if (((error: unknown): error is EvaluationError =>
                        Object.prototype.hasOwnProperty.call(error, 'runtime')
                    )(error))
                        throwError(
                            `Runtime: Hook "${type}" has throw an error ` +
                            `with code "${error.code}" for document ` +
                            `"${modelName}": ` +
                            `"${error.message ?? 'unknown'}"` +
                            `${pathDescription}.`
                        )

                    if (!Object.prototype.hasOwnProperty.call(
                        error, 'empty'
                    ))
                        throw error
                }

                if (![undefined, null].includes(result as null))
                    // @ts-expect-error Typescript cannot determine.
                    localNewDocument = result

                if (parentNames.length === 0) {
                    checkModelType(localNewDocument, localOldDocument)

                    modelName = localNewDocument[typeName] as string

                    setDocumentEnvironment()
                }
            }
        // endregion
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
                                    Object.prototype.hasOwnProperty.call(
                                        newAttachments[fileName], 'data'
                                    ) &&
                                    (
                                        newAttachments[fileName] as
                                            FullAttachment
                                    ).data === null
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
                    updateStrategy =
                        propertyDefinition.updateStrategy ||
                        updateStrategy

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
                updateStrategy =
                    propertyDefinition.updateStrategy || updateStrategy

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

                        changedPath = changedPath.concat(
                            String(name), 'add default value'
                        )
                    }
            }
            // endregion

        // region check given data
        /// region remove new data which already exists
        if (localOldDocument && updateStrategy === 'incremental')
            for (const [name, value] of Object.entries(localNewDocument))
                if (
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
                    const attachments = newValue as Attachments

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
                                    checkPropertyWriteableMutableNullable<
                                        AttachmentType | null
                                    >(
                                        file,
                                        localNewDocument,
                                        localOldDocument,
                                        fileName,
                                        pathDescription
                                    )

                                    break
                                }
                            }

                    continue
                } else if (checkPropertyWriteableMutableNullable<
                    AdditionalPropertiesType | ValueOf<ObjectType>
                >(
                    propertyDefinition as PropertyDefinition<
                        AdditionalPropertiesType, AdditionalDefinition
                    >,
                    localNewDocument,
                    localOldDocument,
                    name,
                    pathDescription
                ))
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
                    let index = 0
                    for (const value of newProperty.slice()) {
                        newProperty[index] = checkPropertyContent<
                            ValueOf<ObjectType>
                        >(
                            value as ValueOf<ObjectType>,
                            `${String(index + 1)}. value in "${String(name)}"`,
                            propertyDefinitionCopy,
                            undefined
                        ).newValue as DocumentContent
                        if ([null, undefined].includes(
                            newProperty[index] as null
                        ))
                            newProperty.splice(index, 1)

                        index += 1
                    }
                    //// endregion
                    if (!(
                        propertyDefinition.preventVersionCreation &&
                        updateStrategy !== 'migrate' ||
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
                            if (updateStrategy === 'fillUp')
                                delete localNewDocument[name]
                        } else
                            changedPath = parentNames.concat(
                                String(name), 'property removed'
                            )

                    if (localNewDocument[name] === undefined)
                        delete localNewDocument[name]
                }
            }
        /// region constraint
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
        /// endregion
        /// region attachment
        if (Object.prototype.hasOwnProperty.call(
            localNewDocument, specialNames.attachment
        )) {
            const attachmentModel =
                model[specialNames.attachment] as Mapping<
                    FileDefinition<AttachmentType, AdditionalDefinition
                >>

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
                                newAttachment.content_type ===
                                    oldAttachment.content_type &&
                                (
                                    (
                                        newAttachment as FullAttachment
                                    ).data === (
                                        oldAttachment as FullAttachment
                                    ).data ||
                                    (
                                        newAttachment as StubAttachment
                                    ).digest === (
                                        oldAttachment as StubAttachment
                                    ).digest
                                )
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

                                if (updateStrategy === 'incremental')
                                    delete newAttachments[fileName]
                            } else
                                changedPath = parentNames.concat(
                                    specialNames.attachment,
                                    fileName,
                                    'attachment updated'
                                )
                        } else if (updateStrategy === 'fillUp')
                            newAttachments[fileName] = oldAttachment
                        else if (updateStrategy === 'replace')
                            changedPath = parentNames.concat(
                                specialNames.attachment,
                                fileName,
                                'attachment removed'
                            )
            }

            for (const [fileName, newAttachment] of Object.entries(
                newAttachments
            )) {
                if (!newAttachment)
                    break

                if ((newAttachment as unknown as FullAttachment).data === null)
                    delete newAttachments[fileName]
                else if (!(
                    oldAttachments &&
                    Object.prototype.hasOwnProperty.call(
                        oldAttachments, fileName
                    ) &&
                    newAttachment.content_type ===
                    oldAttachments[fileName]?.content_type &&
                    (
                        (newAttachment as FullAttachment).data === (
                            oldAttachments[fileName] as FullAttachment
                        ).data ||
                        (newAttachment as StubAttachment).digest === (
                            oldAttachments[fileName] as StubAttachment
                        ).digest
                    )
                ))
                    changedPath = parentNames.concat(
                        specialNames.attachment,
                        fileName,
                        'attachment updated'
                    )
            }
            // endregion
            if (Object.keys(newAttachments).length === 0)
                delete localNewDocument[specialNames.attachment]

            const attachmentToTypeMapping: Mapping<Array<string>> = {}
            for (const type of Object.keys(attachmentModel))
                attachmentToTypeMapping[type] = []

            for (const name of Object.keys(newAttachments)) {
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

                    if (newAttachments[fileName]?.content_type) {
                        if (specification.contentTypePattern) {
                            const patterns = (
                                [] as Array<RegExp | string>
                            ).concat(specification.contentTypePattern)
                            let matched = false
                            for (const pattern of patterns)
                                if (new RegExp(pattern).test(
                                    newAttachments[fileName].content_type
                                )) {
                                    matched = true
                                    break
                                }
                            if (!matched)
                                throwError(
                                    'AttachmentContentType: given ' +
                                    'attachment content type "' +
                                    newAttachments[fileName].content_type +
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
                                    newAttachments[fileName].content_type
                                ))
                                    throwError(
                                        'InvertedAttachmentContentType: ' +
                                        'given attachment content type "' +
                                        newAttachments[fileName].content_type +
                                        '" does satisfy specified regular ' +
                                        'expression pattern ' +
                                        `"${pattern.toString()}" from type ` +
                                        `"${type}"${pathDescription}.`
                                    )
                    }

                    let length = 0
                    if (
                        newAttachments[fileName] &&
                        'length' in newAttachments[fileName]
                    )
                        length = (
                            newAttachments[fileName] as StubAttachment
                        ).length
                    else if (
                        newAttachments[fileName] &&
                        'data' in newAttachments[fileName]
                    )
                        if (
                            typeof Buffer !== 'undefined' &&
                            'byteLength' in Buffer
                        )
                            length = Buffer.byteLength(
                                (newAttachments[fileName] as
                                    FullAttachment
                                ).data as FirstParameter<
                                    typeof Buffer['byteLength']
                                >,
                                'base64'
                            )
                        else
                            length = ((
                                newAttachments[fileName] as FullAttachment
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
        /// endregion
        // endregion
        if (
            localOldDocument &&
            Object.prototype.hasOwnProperty.call(
                localOldDocument, specialNames.attachment
            ) &&
            Object.keys(
                localOldDocument[specialNames.attachment] as Attachments
            ).length === 0
        )
            delete localOldDocument[specialNames.attachment]

        if (localOldDocument) {
            // region fill up old additional properties if desired
            if (
                additionalPropertyDefinition &&
                (
                    additionalPropertyDefinition.updateStrategy ||
                    updateStrategy
                ) === 'fillUp'
            )
                for (const name of Object.keys(localOldDocument))
                    if (!Object.prototype.hasOwnProperty.call(
                        localNewDocument, name
                    ))
                        (
                            localNewDocument as
                                Mapping<AdditionalPropertiesType>
                        )[name] = localOldDocument[name]
            // endregion
            if (changedPath.length === 0 && updateStrategy === 'migrate')
                for (const name of Object.keys(localOldDocument))
                    if (!Object.prototype.hasOwnProperty.call(
                        localNewDocument, name
                    ))
                        changedPath = parentNames.concat(
                            name, 'migrate removed property'
                        )
        }

        return {changedPath, newDocument: localNewDocument}
    }
    // endregion
    const BASIC_SCOPE: BasicScope<
        ObjectType,
        AttachmentType,
        AdditionalDefinition,
        AdditionalPropertiesType
    > = {
        attachmentWithPrefixExists,
        checkDocument,
        deepCopy,
        getDateTime,
        getEffectiveValue,
        getFileNameByPrefix,
        isDefinedPropertyValue,
        serialize,

        id,
        revision,

        idName,
        revisionName,
        specialNames,
        typeName,

        modelConfiguration,
        models,

        now,
        nowUTCTimestamp,

        securitySettings,

        userContext,

        originalNewDocument
    }

    const newAttachments =
        newDocument[specialNames.attachment] as Attachments
    // region migrate attachment content types
    if (newDocument[specialNames.attachment])
        for (const attachment of Object.values(newAttachments))
            if (attachment?.contentType) {
                // eslint-disable-next-line camelcase
                attachment.content_type = attachment.contentType
                delete attachment.contentType
            }
    // endregion

    checkModelType(newDocument, oldDocument)

    const modelName = newDocument[typeName] as string
    const model: ModelType = models[modelName]

    const result =
        checkDocument(newDocument, oldDocument, modelName, model)

    // region check if changes happened
    if (
        result.newDocument._deleted &&
        !oldDocument ||
        !(
            result.newDocument._deleted &&
            result.newDocument._deleted !== oldDocument?._deleted ||
            result.changedPath.length
        )
    )
        throwError(
            'NoChange: No new data given. New document: ' +
            `${serialize(newDocument)}; old document: ` +
            `${serialize(oldDocument)}.`
        )
    // endregion
    // region add metadata to security object for further processing
    if (Object.prototype.hasOwnProperty.call(
        securitySettings,
        modelConfiguration.property.name.validatedDocumentsCache
    ))
        (securitySettings[
            modelConfiguration.property.name.validatedDocumentsCache as
                keyof SecuritySettings
        ] as Set<string>).add(`${id}-${revision}`)
    else
        (securitySettings[
            modelConfiguration.property.name.validatedDocumentsCache as
                keyof SecuritySettings
        ] as Set<string>) = new Set([`${id}-${revision}`])
    // endregion

    void log.debug(
        `Document has changes in "${result.changedPath.join('.')}".`
    )
    void log.debug('Determined new document:', result.newDocument)

    return result.newDocument
}

export const databaseHelper = {
    authorize,
    validateDocumentUpdate
}
export default databaseHelper
