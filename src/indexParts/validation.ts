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

import type {Constraint, PropertyDefinition} from '../type'

import {isObject, represent} from 'clientnode'

import {
    determineModelRolesMapping, ensureValidationDocumentPresence, log
} from '../helper'

import type {LoadServiceContext} from './context'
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
