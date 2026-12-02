// -*- coding: utf-8 -*-
/** @module databaseHelperParts/context */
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
import type {ValueOf} from 'clientnode'

import type {
    Attachment,
    BaseModelConfiguration,
    BasicScope,
    CheckedDocumentResult,
    CheckedPropertyResult,
    EvaluationResult,
    Model,
    Models,
    PartialFullDocument,
    PropertyDefinition,
    UpdateStrategy
} from '../type'

import type {ModelTypeContext} from './modelType'
import type {createPropertyAccessChecker} from './property/access'
import type {createPropertyConstraintsChecker} from './property/constraints'
import type {createPropertyHooks} from './property/hooks'
// endregion
export type PropertyValueOf<
    ObjectType extends object,
    AttachmentType extends Attachment,
    AdditionalPropertiesType
> = AdditionalPropertiesType | AttachmentType | ValueOf<ObjectType> | null
/**
 * Evaluates given expression or code with the basic scope of the current
 * validation extended by given scope.
 */
export type ContextEvaluate<
    ObjectType extends object,
    AttachmentType extends Attachment,
    AdditionalDefinition extends object,
    AdditionalPropertiesType
> = <Type, Scope>(
    givenExpression?: null | string,
    isEvaluation?: boolean,
    givenScope?: Scope
) => EvaluationResult<
    ObjectType,
    Type | undefined,
    keyof PartialFullDocument<ObjectType, AdditionalPropertiesType>,
    AttachmentType,
    AdditionalDefinition,
    AdditionalPropertiesType,
    BasicScope<
        ObjectType,
        AttachmentType,
        AdditionalDefinition,
        AdditionalPropertiesType
    > &
    {code: string} &
    Scope
>
export type CheckPropertyContent<
    ObjectType extends object,
    AttachmentType extends Attachment,
    AdditionalDefinition extends object,
    AdditionalPropertiesType
> = <
    Type extends PropertyValueOf<
        ObjectType, AttachmentType, AdditionalPropertiesType
    >
>(
    newValue: Type,
    name: string,
    propertyDefinition: PropertyDefinition<Type, AdditionalDefinition>,
    oldValue?: Type
) => CheckedPropertyResult<Type>
/**
 * Everything a property check needs to know about the (nested) document
 * currently checked and the validation it belongs to.
 */
export interface PropertyContext<
    ObjectType extends object,
    AttachmentType extends Attachment,
    AdditionalDefinition extends object,
    AdditionalPropertiesType
> {
    checkDocument: (
        newDocument: PartialFullDocument<ObjectType, AdditionalPropertiesType>,
        oldDocument: (
            null | PartialFullDocument<ObjectType, AdditionalPropertiesType>
        ),
        modelName: string,
        model: Model<
            ObjectType,
            AttachmentType,
            AdditionalDefinition,
            AdditionalPropertiesType
        >,
        parentNames: Array<string>,
        updateStrategy: UpdateStrategy
    ) => CheckedDocumentResult<ObjectType, AdditionalPropertiesType>
    evaluate: ContextEvaluate<
        ObjectType,
        AttachmentType,
        AdditionalDefinition,
        AdditionalPropertiesType
    >
    /*
        NOTE: The document's update strategy changes while its properties are
        checked, so it has to be determined on each call.
    */
    getUpdateStrategy: () => UpdateStrategy
    ignoreIfNoOldDocument: boolean
    model: Model<
        ObjectType,
        AttachmentType,
        AdditionalDefinition,
        AdditionalPropertiesType
    >
    modelConfiguration: BaseModelConfiguration<
        ObjectType, AdditionalDefinition
    >
    modelName: string
    models: Models<
        ObjectType,
        AttachmentType,
        AdditionalDefinition,
        AdditionalPropertiesType
    >
    /*
        NOTE: Document create and update hooks may replace the checked
        document, so "newDocument" has to be read when needed (the context
        provides it via a getter).
    */
    readonly newDocument: PartialFullDocument<
        ObjectType, AdditionalPropertiesType
    >
    oldDocument: null | PartialFullDocument<
        ObjectType, AdditionalPropertiesType
    >
    parentNames: Array<string>
    pathDescription: string
    saveDateTimeAsNumber: boolean
    serialize: (value: unknown) => string
}
/**
 * Everything a document level check needs: the property context plus the
 * property checkers created for the currently checked document.
 */
export interface DocumentContext<
    ObjectType extends object,
    AttachmentType extends Attachment,
    AdditionalDefinition extends object,
    AdditionalPropertiesType
> extends PropertyContext<
    ObjectType,
    AttachmentType,
    AdditionalDefinition,
    AdditionalPropertiesType
> {
    additionalPropertyDefinition: (
        PropertyDefinition<AdditionalPropertiesType, AdditionalDefinition> |
        undefined
    )
    checkPropertyConstraints: ReturnType<
        typeof createPropertyConstraintsChecker<
            ObjectType,
            AttachmentType,
            AdditionalDefinition,
            AdditionalPropertiesType
        >
    >
    checkPropertyContent: CheckPropertyContent<
        ObjectType,
        AttachmentType,
        AdditionalDefinition,
        AdditionalPropertiesType
    >
    checkPropertyWriteableMutableNullable: ReturnType<
        typeof createPropertyAccessChecker<
            ObjectType,
            AttachmentType,
            AdditionalDefinition,
            AdditionalPropertiesType
        >
    >
    isDefinedPropertyValue: (
        name: keyof ObjectType,
        document?: PartialFullDocument<ObjectType, AdditionalPropertiesType>
    ) => boolean
    modelTypeContext: ModelTypeContext<ObjectType, AdditionalDefinition>
    runCreatePropertyHook: ReturnType<
        typeof createPropertyHooks<
            ObjectType,
            AttachmentType,
            AdditionalDefinition,
            AdditionalPropertiesType
        >
    >['runCreatePropertyHook']
    runUpdatePropertyHook: ReturnType<
        typeof createPropertyHooks<
            ObjectType,
            AttachmentType,
            AdditionalDefinition,
            AdditionalPropertiesType
        >
    >['runUpdatePropertyHook']
    setDocumentEnvironment: (
        document: PartialFullDocument<ObjectType, AdditionalPropertiesType>
    ) => void
    setNewDocument: (
        document: PartialFullDocument<ObjectType, AdditionalPropertiesType>
    ) => void
    setUpdateStrategy: (updateStrategy: UpdateStrategy) => void
    specifiedPropertyNames: Array<keyof ObjectType>
}
