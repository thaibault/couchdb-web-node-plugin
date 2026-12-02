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
    Attachment,
    BaseModel,
    BaseModelConfiguration,
    BasicScope,
    CheckedDocumentResult,
    CommonScope,
    Constraint,
    Document,
    DocumentContent,
    EvaluationError,
    EvaluationResult,
    FileDefinition,
    FullAttachment,
    Model,
    Models,
    PartialFullDocument,
    PropertyDefinition,
    SecuritySettings,
    SpecialPropertyNames,
    StubAttachment,
    UpdateStrategy,
    UserContext, Type
} from './type'

import {authorize} from './databaseHelperParts/authorize'
import {
    determineJSONEnvironment, log, throwError
} from './databaseHelperParts/environment'
import {
    createGenericHelpers,
    evaluate as evaluateExpression,
    fileNameMatchesModelType,
    getDateTime
} from './databaseHelperParts/generic'
import {
    checkModelType, determineOldModelMapping
} from './databaseHelperParts/modelType'
import type {
    CheckPropertyContent, PropertyContext
} from './databaseHelperParts/context'
import {
    createPropertyAccessChecker
} from './databaseHelperParts/property/access'
import {
    createPropertyConstraintsChecker
} from './databaseHelperParts/property/constraints'
import {
    createPropertyContentChecker
} from './databaseHelperParts/property/content'
import {createPropertyHooks} from './databaseHelperParts/property/hooks'
// endregion
export {authorize, log}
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
     * Updates the current "id" and "revision" from given document.
     * @param document - Document to take "id" and "revision" from. Defaults
     * to the given new document but document hooks may replace it.
     */
    const setDocumentEnvironment = (
        document: PartialFullDocumentType = newDocument
    ) => {
        id = Object.prototype.hasOwnProperty.call(document, idName) ?
            document[idName] as string :
            ''
        revision = Object.prototype.hasOwnProperty.call(
            document, revisionName
        ) ?
            document[revisionName] as string :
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

    const modelTypeContext = {
        checkPublicModelType,
        modelConfiguration,
        models,
        oldModelMapping: determineOldModelMapping(
            models, specialNames, modelConfiguration.updateStrategy
        )
    }

    const {deepCopy, serializeData} =
        determineJSONEnvironment(toJSON, fromJSON)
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
    const originalNewDocument = deepCopy(newDocument)

    const {
        attachmentWithPrefixExists,
        getEffectiveValue,
        getFileNameByPrefix,
        isDefinedPropertyValue,
        serialize
    } = createGenericHelpers<
        ObjectType, AttachmentType, AdditionalPropertiesType
    >({
        newDocument,
        originalNewDocument,
        oldDocument,
        serializeData,
        specialNames
    })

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
    > =>
            evaluateExpression<Type, Scope, typeof BASIC_SCOPE>(
                BASIC_SCOPE,
                serialize,
                givenExpression,
                isEvaluation,
                givenScope
            )
    /// endregion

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
     * @param visitedModelNames - Model names the document had before document
     * hooks changed its type.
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
        ignoreIfNoOldDocument = false,
        visitedModelNames: Array<string> = []
    ): CheckedDocumentResult<ObjectType, AdditionalPropertiesType> => {
        const pathDescription =
            parentNames.length ? ` in "${parentNames.join('" -> "')}"` : ''
        let changedPath: Array<string> = []

        const givenUpdateStrategy = updateStrategy
        if (Object.prototype.hasOwnProperty.call(
            model, specialNames.updateStrategy
        ))
            updateStrategy =
                model[specialNames.updateStrategy] as UpdateStrategy
        let documentUpdateStrategy: undefined | UpdateStrategy
        if (Object.prototype.hasOwnProperty.call(
            localNewDocument, specialNames.updateStrategy
        )) {
            documentUpdateStrategy = updateStrategy =
                localNewDocument[specialNames.updateStrategy] as UpdateStrategy
            delete localNewDocument[specialNames.updateStrategy]
        }
        if (Object.prototype.hasOwnProperty.call(
            localNewDocument, specialNames.ignoreIfNoOldDocument
        )) {
            ignoreIfNoOldDocument =
                localNewDocument[specialNames.ignoreIfNoOldDocument] as boolean
            delete localNewDocument[specialNames.ignoreIfNoOldDocument]
        }

        if (ignoreIfNoOldDocument && !localOldDocument)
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
        /**
         * Checks the document again from scratch against the model of given
         * (by a document hook changed) model name.
         * @param newModelName - Model name the document hooks determined.
         * @returns Result of checking the document as an instance of the new
         * model.
         */
        const checkAsNewModel = (
            newModelName: string
        ): CheckedDocumentResult<ObjectType, AdditionalPropertiesType> => {
            const modelNames = visitedModelNames.concat(modelName)
            if (modelNames.includes(newModelName))
                throwError(
                    'ModelTypeCycle: Document hooks change the model type ' +
                    `in a cycle ("${modelNames.concat(newModelName).join(
                        '" -> "'
                    )}")${pathDescription}.`
                )

            // Restore an explicitly given update strategy for the new model.
            if (documentUpdateStrategy)
                localNewDocument[specialNames.updateStrategy] =
                    documentUpdateStrategy

            return checkDocument(
                localNewDocument,
                localOldDocument,
                newModelName,
                models[newModelName],
                parentNames,
                givenUpdateStrategy,
                ignoreIfNoOldDocument,
                modelNames
            )
        }
        // region property checks
        const propertyContext: PropertyContext<
            ObjectType,
            AttachmentType,
            AdditionalDefinition,
            AdditionalPropertiesType
        > = {
            checkDocument,
            evaluate,
            getUpdateStrategy: () => updateStrategy,
            ignoreIfNoOldDocument,
            model,
            modelConfiguration,
            modelName,
            models,
            get newDocument() {
                return localNewDocument
            },
            oldDocument: localOldDocument,
            parentNames,
            pathDescription,
            saveDateTimeAsNumber,
            serialize
        }

        const checkPropertyConstraints = createPropertyConstraintsChecker(
            propertyContext,
            <Type extends PropertyValue>(
                newValue: Type,
                name: string,
                propertyDefinition: PropertyDefinition<
                    Type, AdditionalDefinition
                >,
                oldValue?: Type
            ) => checkPropertyContent<Type>(
                newValue, name, propertyDefinition, oldValue
            )
        )
        const checkPropertyContent: CheckPropertyContent<
            ObjectType,
            AttachmentType,
            AdditionalDefinition,
            AdditionalPropertiesType
        > = createPropertyContentChecker(
            propertyContext, checkPropertyConstraints
        )
        const checkPropertyWriteableMutableNullable =
            createPropertyAccessChecker(propertyContext)
        const {runCreatePropertyHook, runUpdatePropertyHook} =
            createPropertyHooks(propertyContext, checkPropertyContent)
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
                        checkModelType(
                            localNewDocument, localOldDocument, modelTypeContext
                        )

                        setDocumentEnvironment(localNewDocument)

                        if (localNewDocument[typeName] !== modelName)
                            return checkAsNewModel(
                                localNewDocument[typeName] as string
                            )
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
                    checkModelType(
                        localNewDocument, localOldDocument, modelTypeContext
                    )

                    setDocumentEnvironment(localNewDocument)

                    if (localNewDocument[typeName] !== modelName)
                        return checkAsNewModel(
                            localNewDocument[typeName] as string
                        )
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
                                    const result =
                                        checkPropertyWriteableMutableNullable<
                                            AttachmentType | null
                                        >(
                                            file,
                                            localNewDocument,
                                            localOldDocument,
                                            fileName,
                                            pathDescription
                                        )
                                    if (result.changedPath)
                                        changedPath = result.changedPath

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

        /*
            NOTE: Document hooks may change "id" and "revision" so they have to
            be determined when an expression is evaluated (the scope is copied
            for each evaluation).
        */
        get id() {
            return id
        },
        get revision() {
            return revision
        },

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

    checkModelType(newDocument, oldDocument, modelTypeContext)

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
