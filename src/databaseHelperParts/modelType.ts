// -*- coding: utf-8 -*-
/** @module databaseHelperParts/modelType */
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
    BaseModelConfiguration, PartialFullDocument, SpecialPropertyNames
} from '../type'

import {throwError} from './environment'
// endregion
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
export interface ModelTypeContext<
    ObjectType extends object = object,
    AdditionalDefinition extends object = Mapping<unknown>
> {
    checkPublicModelType: boolean
    modelConfiguration: BaseModelConfiguration<
        ObjectType, AdditionalDefinition
    >
    models: object
    oldModelMapping: Mapping
}
/**
 * Maps each old model name to its current one. Only relevant if the "migrate"
 * update strategy is configured, otherwise the mapping is empty.
 * @param models - Models specification object.
 * @param specialNames - Special property names configuration.
 * @param updateStrategy - Configured global update strategy.
 * @returns Mapping from old to current model names.
 */
export const determineOldModelMapping = (
    models: Mapping<object>,
    specialNames: SpecialPropertyNames,
    updateStrategy: string
): Mapping => {
    const oldModelMapping: Mapping = {}

    if (updateStrategy === 'migrate')
        for (const [name, model] of Object.entries(models))
            if (
                Object.prototype.hasOwnProperty.call(
                    model, specialNames.oldType
                ) &&
                (model as Mapping<unknown>)[specialNames.oldType]
            )
                for (const oldName of ([] as Array<string>).concat(
                    (model as Mapping<unknown>)[specialNames.oldType] as
                        Array<string>
                ))
                    oldModelMapping[oldName] = name

    return oldModelMapping
}
/**
 * Ensures given document has a public and specified model type. Takes over
 * the old document's type if allowed by the update strategy and maps old
 * model names to their new ones.
 * @param localNewDocument - Document to check.
 * @param localOldDocument - Previous version of the document.
 * @param context - Model configuration, models and old model name mapping.
 * @param context.checkPublicModelType - Indicates whether to accept public
 * model types only.
 * @param context.modelConfiguration - Model configuration object.
 * @param context.models - Models specification object.
 * @param context.oldModelMapping - Mapping from old to current model names.
 */
export const checkModelType = <
    ObjectType extends object = object,
    AdditionalDefinition extends object = Mapping<unknown>,
    AdditionalPropertiesType = unknown
>(
        localNewDocument: PartialFullDocument<
            ObjectType, AdditionalPropertiesType
        >,
        localOldDocument: null | PartialFullDocument<
            ObjectType, AdditionalPropertiesType
        >,
        {
            checkPublicModelType,
            modelConfiguration,
            models,
            oldModelMapping
        }: ModelTypeContext<ObjectType, AdditionalDefinition>
    ) => {
    const typeName = modelConfiguration.property.name.special.type

    if (!Object.prototype.hasOwnProperty.call(localNewDocument, typeName))
        if (
            localOldDocument &&
            Object.prototype.hasOwnProperty.call(localOldDocument, typeName) &&
            ['fillUp', 'migrate'].includes(modelConfiguration.updateStrategy)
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
            'TypeName: You have to specify a model type which matches "' +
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
                `${localNewDocument[typeName] as string}" is not specified.`
            )
}
