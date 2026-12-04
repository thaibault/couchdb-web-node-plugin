// -*- coding: utf-8 -*-
/** @module indexParts/validation */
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
import type {
    Constraint, FullDocument, Models, PropertyDefinition
} from '../type'

import {copy, isObject, represent} from 'clientnode'

import {validateDocumentUpdate} from '../databaseHelper'
import {
    applyModelsInheritance,
    determineModelRolesMapping,
    ensureValidationDocumentPresence,
    log
} from '../helper'

import type {LoadServiceContext, PreLoadServiceContext} from './context'
// endregion
/**
 * Generates or updates the design documents containing the authentication and
 * validation code.
 * @param context - Values to act on.
 * @returns A promise resolving when finished.
 */
export const updateValidationDesignDocuments = async (
    context: Pick<
        LoadServiceContext,
        'configuration' |
        'couchdb' |
        'databaseHelperCode' |
        'idName' |
        'modelConfiguration' |
        'models' |
        'revisionName' |
        'specialNames'
    >
): Promise<void> => {
    const {
        configuration,
        couchdb,
        databaseHelperCode,
        idName,
        modelConfiguration,
        models,
        revisionName,
        specialNames
    } = context

    for (const type of [
        {
            description: 'Authorization',
            methodName: 'authorize',
            name: 'authorization',
            serializedParameter:
                JSON.stringify(determineModelRolesMapping(
                    configuration.couchdb.model
                )) +
                ', false, ' +
                JSON.stringify(
                    configuration.couchdb.model.property.name.special
                )
        },
        {
            description: 'Model specification',
            methodName: 'validateDocumentUpdate',
            name: 'validation',
            serializedParameter:
                `${JSON.stringify(modelConfiguration)}, ` +
                JSON.stringify(models)
        }
    ] as const) {
        /*
            NOTE: This code should be widely supported since no transpiler
            can interact here easily.
            NOTE: The "require" function is provided by the couchdb
            environment and not a node commonjs module loading method.
        */
        const code: string = 'function(...parameters) {\n' +
            `    return require('helper').${type.methodName}` +
                `(...parameters.concat([${type.serializedParameter}]` +
                '))\n' +
            '}'

        try {
            /* eslint-disable @typescript-eslint/no-implied-eval */
            new Function(`return ${code}`)
            /* eslint-enable @typescript-eslint/no-implied-eval */
        } catch (error) {
            throw new Error(
                `Generated ${type.name} code "${code}" doesn't compile:` +
                ` ${represent(error)}`,
                {cause: error}
            )
        }

        if (configuration.core.debug)
            void log.debug(`${type.name} code: \n\n"${code}" integrated.`)

        await ensureValidationDocumentPresence(
            couchdb.connection,
            type.name,
            {
                helper: databaseHelperCode,
                // eslint-disable-next-line camelcase
                validate_doc_update: code
            },
            type.description,
            true,
            idName,
            revisionName,
            specialNames.designDocumentNamePrefix
        )
    }
}
/**
 * Checks whether all configured constraint descriptions compile.
 * @param context - Values to act on.
 */
export const checkConstraintDescriptions = (
    context: Pick<LoadServiceContext, 'models' | 'specialNames'>
): void => {
    const {models, specialNames} = context

    for (const [modelName, model] of Object.entries(models))
        for (const [name, specification] of Object.entries(model))
            if (([
                specialNames.constraint.execution,
                specialNames.constraint.expression
            ] as Array<string>).includes(name)) {
                for (const constraint of (
                    [] as Array<Constraint>
                ).concat(specification as Array<Constraint>))
                    if (constraint.description)
                        /*
                            eslint-disable
                            @typescript-eslint/no-implied-eval
                        */
                        try {
                            new Function(
                                `return ${constraint.description}`
                            )
                        } catch (error) {
                            throw new Error(
                                `Specified constraint description "` +
                                `${constraint.description}" for model ` +
                                `"${modelName}" doesn't compile: ` +
                                represent(error),
                                {cause: error}
                            )
                        }
                        /*
                            eslint-enable
                            @typescript-eslint/no-implied-eval
                        */
            } else
                for (const type of [
                    'conflictingConstraintExpression',
                    'conflictingConstraintExecution',
                    'constraintExpression',
                    'constraintExecution'
                ] as const)
                    if (isObject(specification)) {
                        const constraint: (Constraint | null | undefined) =
                            (specification as PropertyDefinition)[
                                type
                            ]

                        /*
                            eslint-disable
                            @typescript-eslint/no-implied-eval
                        */
                        if (constraint?.description)
                            try {
                                new Function(constraint.description)
                            } catch (error) {
                                throw new Error(
                                    'Specified constraint ' +
                                    'description "' +
                                    constraint.description +
                                    `" for model "${modelName}" in ` +
                                    `property "${name}" as "${type}"` +
                                    ' doesn\'t compile: ' +
                                    represent(error),
                                    {cause: error}
                                )
                            }
                        /*
                            eslint-enable
                            @typescript-eslint/no-implied-eval
                        */
                    }
}
/**
 * Provides the "validateDocument" service to validate documents against the
 * configured models (to be used by other plugins).
 * @param context - Values to act on.
 */
export const addDocumentValidation = (
    context: Pick<PreLoadServiceContext, 'configuration' | 'couchdb'>
): void => {
    const {configuration, couchdb} = context

    const modelConfiguration = copy(configuration.model)
    delete (modelConfiguration.property as
        {defaultDefinition?: PropertyDefinition}
    ).defaultDefinition
    delete (modelConfiguration as {entities?: Models}).entities
    const models = applyModelsInheritance(configuration.model)

    // Export validate document function to be used by other plugins.
    couchdb.validateDocument = (
        document: FullDocument,
        options: {
            checkPublicModelType?: boolean
            type?: string
            oldDocument?: FullDocument
        }
    ): Error | true => {
        const oldDocument = copy(options.oldDocument ?? document)
        const checkPublicModelType = Boolean(options.checkPublicModelType)
        document = copy(document)

        document[configuration.model.property.name.special.updateStrategy] =
            'migrate'

        if (options.type)
            document[modelConfiguration.property.name.special.type] =
                oldDocument[modelConfiguration.property.name.special.type] =
                options.type

        try {
            validateDocumentUpdate(
                /*
                    NOTE: Removed property marked with "null" will be removed
                    so final removing would be skipped if we do not use a copy
                    here.
                */
                document,
                /*
                    NOTE: During processing attachments sub object will be
                    manipulated so copying is needed to copy to avoid
                    unexpected behavior in this context.
                */
                oldDocument,
                {
                    db: configuration.databaseName,
                    name: configuration.admin.name,
                    roles: ['_admin']
                },
                // NOTE: We need a copy to ignore validated document caches.s
                copy(configuration.security[configuration.databaseName]),
                modelConfiguration,
                models,
                checkPublicModelType
            )
            return true
        } catch (error) {
            if (
                Object.prototype.hasOwnProperty.call(error, 'forbidden') &&
                (error as {forbidden: string}).forbidden.startsWith(
                    'NoChange:'
                )
            )
                return true

            return error as Error
        }
    }
}
