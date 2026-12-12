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
import type {Mapping, ValueOf} from 'clientnode'

import type {
    Attachment,
    BaseModelConfiguration,
    BasicScope,
    CheckedDocumentResult,
    Document,
    EvaluationResult,
    Model,
    Models,
    PartialFullDocument,
    PropertyDefinition,
    SecuritySettings,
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
    getDateTime
} from './databaseHelperParts/generic'
import {
    checkModelType, determineOldModelMapping
} from './databaseHelperParts/modelType'
import type {
    CheckPropertyContent, DocumentContext
} from './databaseHelperParts/context'
import {
    checkAttachments
} from './databaseHelperParts/document/attachments'
import {
    checkDocumentConstraints
} from './databaseHelperParts/document/constraints'
import {checkGivenData} from './databaseHelperParts/document/givenData'
import {checkPresence} from './databaseHelperParts/document/presence'
import {runDocumentHooks} from './databaseHelperParts/document/hooks'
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
            const requestedUpdateStrategy =
                localNewDocument[specialNames.updateStrategy] as UpdateStrategy
            /*
                NOTE: The "migrate" strategy bypasses immutability checks and
                user tracking hooks so only administrators (e.g. the
                automatic migration process) are allowed to request it.
            */
            if (
                requestedUpdateStrategy === 'migrate' &&
                !(userContext.roles ?? []).includes('_admin')
            )
                throwError(
                    'Unauthorized: Update strategy "migrate" is reserved ' +
                    `for administrators${pathDescription}.`
                )
            documentUpdateStrategy = updateStrategy = requestedUpdateStrategy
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
        const specifiedPropertyNames = (
            Object.keys(model) as Array<keyof PartialFullDocumentType>
        )
            .filter((name) =>
                !specialPropertyNames.includes(name as keyof Type)
            ) as Array<keyof ObjectType>
        // region document context and property checks
        /*
            NOTE: Property checkers are created from this context, so it
            provides them lazily.
        */
        const documentContext: DocumentContext<
            ObjectType,
            AttachmentType,
            AdditionalDefinition,
            AdditionalPropertiesType
        > = {
            additionalPropertyDefinition,
            get checkPropertyConstraints() {
                return checkPropertyConstraints
            },
            get checkPropertyContent() {
                return checkPropertyContent
            },
            get checkPropertyWriteableMutableNullable() {
                return checkPropertyWriteableMutableNullable
            },
            checkDocument,
            evaluate,
            getUpdateStrategy: () => updateStrategy,
            ignoreIfNoOldDocument,
            isDefinedPropertyValue,
            model,
            modelConfiguration,
            modelName,
            modelTypeContext,
            models,
            get newDocument() {
                return localNewDocument
            },
            oldDocument: localOldDocument,
            parentNames,
            pathDescription,
            get runCreatePropertyHook() {
                return runCreatePropertyHook
            },
            get runUpdatePropertyHook() {
                return runUpdatePropertyHook
            },
            saveDateTimeAsNumber,
            serialize,
            setDocumentEnvironment,
            setNewDocument: (document: PartialFullDocumentType) => {
                localNewDocument = document
            },
            specifiedPropertyNames
        }

        const checkPropertyConstraints = createPropertyConstraintsChecker(
            documentContext,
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
            documentContext, checkPropertyConstraints
        )
        const checkPropertyWriteableMutableNullable =
            createPropertyAccessChecker(documentContext)
        const {runCreatePropertyHook, runUpdatePropertyHook} =
            createPropertyHooks(documentContext, checkPropertyContent)
        // endregion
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
        // region run create and update document hooks
        for (const operation of ['create', 'update'] as const) {
            const newModelName = runDocumentHooks(documentContext, operation)
            if (newModelName !== undefined)
                return checkAsNewModel(newModelName)
        }
        // endregion
        changedPath = checkPresence(documentContext, changedPath)
        changedPath = checkGivenData(documentContext, changedPath)
        checkDocumentConstraints(documentContext)
        changedPath = checkAttachments(documentContext, changedPath)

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
