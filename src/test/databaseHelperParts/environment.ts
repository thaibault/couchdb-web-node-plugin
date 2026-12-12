// #!/usr/bin/env babel-node
// -*- coding: utf-8 -*-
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
    FirstParameter,
    RecursivePartial,
    SecondParameter
} from 'clientnode'

import type {
    BaseModel,
    Configuration,
    Document,
    ModelConfiguration,
    PartialFullDocument,
    SpecialPropertyNames
} from '../../type'

import {copy, extend} from 'clientnode'

import {expect} from '@jest/globals'

import {validateDocumentUpdate} from '../../databaseHelper'
import {applyModelsInheritance} from '../../helper'
import packageConfiguration from '../../../package.json'
// endregion
export const configuration: Configuration =
    packageConfiguration.webNode as unknown as Configuration

export const specialNames: SpecialPropertyNames =
    configuration.couchdb.model.property.name.special

export const {
    attachment: attachmentName,
    id: idName,
    revision: revisionName,
    type: typeName
} = specialNames

export const baseDocument: Document =
    {[idName]: '', [revisionName]: '', [typeName]: 'base'}

export const ADMIN_USER_CONTEXT = {roles: ['_admin']}

export const UPDATE_STRATEGIES = ['fillUp', 'incremental', 'replace'] as const

export type NormalizedForbiddenTest =
    [
        [
            FirstParameter<typeof validateDocumentUpdate>,
            SecondParameter<typeof validateDocumentUpdate>?,
            Parameters<typeof validateDocumentUpdate>[2]?
        ],
        RecursivePartial<ModelConfiguration<{
            a: unknown
            b: unknown
        }>>,
        string
    ]
export type ForbiddenTest =
    NormalizedForbiddenTest |
    [
        [
            FirstParameter<typeof validateDocumentUpdate>,
            SecondParameter<typeof validateDocumentUpdate>?,
            Parameters<typeof validateDocumentUpdate>[2]?
        ],
        string
    ]
export type AllowedTest = [
    [
        Parameters<typeof validateDocumentUpdate>[0],
        Parameters<typeof validateDocumentUpdate>[1]?,
        Parameters<typeof validateDocumentUpdate>[2]?,
        Parameters<typeof validateDocumentUpdate>[3]?
    ],
    RecursivePartial<ModelConfiguration<{
        a: unknown
        b: unknown
        c: unknown
        class: unknown
        type: unknown
    }>>,
    {
        fillUp: ReturnType<typeof validateDocumentUpdate>
        incremental: ReturnType<typeof validateDocumentUpdate>
        replace: ReturnType<typeof validateDocumentUpdate>
    }
]
/**
 * Creates validation test runners for given update strategy.
 * @param updateStrategy - Update strategy to run validations with.
 * @returns Mapping of test runners and the used default model
 * configuration.
 */
export const createValidationTesters = (
    updateStrategy: typeof UPDATE_STRATEGIES[number]
) => {
    let only = false
    let skip = false
    const defaultModelConfiguration: ModelConfiguration = {
        // Numbers are safe across different implementations.
        ...copy(configuration.couchdb.model),
        dateTimeFormat: 'number',
        updateStrategy
    }

    for (const propertyName of Object.keys(
        defaultModelConfiguration.entities._base
    ))
        if (propertyName !== typeName)
            delete defaultModelConfiguration.entities._base[
                propertyName as keyof BaseModel
            ]
    /**
     * Runs given validation test expecting an error matching the given
     * error pattern (or the given result if no error is specified).
     * @param givenTest - Test parameters, optional model configuration and
     * expected error or result.
     */
    const forbiddenTester = (...givenTest: ForbiddenTest): void => {
        const test = givenTest as NormalizedForbiddenTest
        if (givenTest.length < 3)
            (test as unknown as Array<unknown>).splice(1, 0, {})

        const modelConfiguration: ModelConfiguration = extend(
            true,
            copy(defaultModelConfiguration),
            test[1] as Partial<ModelConfiguration>
        )
        const models = applyModelsInheritance(modelConfiguration)

        delete (
            modelConfiguration.property as
                Partial<ModelConfiguration['property']>
        ).defaultDefinition
        delete (modelConfiguration as Partial<ModelConfiguration>)
            .entities

        const parameters: Parameters<typeof validateDocumentUpdate> =
            (test[0] as unknown as Array<unknown>)
                .concat([null, {}, {}].slice(test[0].length - 1))
                .concat(modelConfiguration, models) as
                Parameters<typeof validateDocumentUpdate>

        if (Array.isArray(test[2])) {
            expect((): PartialFullDocument =>
                validateDocumentUpdate(...parameters)
            ).toThrow(new RegExp(
                `^${test[2][0] as string}: [\\s\\S]+` +
                `"${test[2][1] as string}: [\\s\\S]+[.!]"[.!]$`,
                's'
            ))

            return
        }

        if (typeof test[2] !== 'string') {
            expect(validateDocumentUpdate(...parameters))
                .toStrictEqual(test[2])

            return
        }

        expect((): PartialFullDocument =>
            validateDocumentUpdate(...parameters)
        ).toThrow(new RegExp(`^${test[2]}: .+[.!]$`, 's'))
    }
    /**
     * Runs given validation test expecting the result specified for the
     * current update strategy.
     * @param parameters - Validation function parameters.
     * @param givenModelConfiguration - Model configuration to apply.
     * @param expected - Expected results per update strategy.
     */
    const allowedTester = (
        parameters: AllowedTest[0],
        givenModelConfiguration: AllowedTest[1],
        expected: AllowedTest[2]
    ): void => {
        // @ts-expect-error Is complaining about "autoMigrationPath".
        const modelConfiguration: ModelConfiguration = extend(
            true,
            copy(defaultModelConfiguration),
            givenModelConfiguration as ModelConfiguration
        )
        const models = applyModelsInheritance(modelConfiguration)

        delete (
            modelConfiguration.property as
                Partial<ModelConfiguration['property']>
        ).defaultDefinition
        delete (modelConfiguration as Partial<ModelConfiguration>)
            .entities

        expect(validateDocumentUpdate(
            ...(
                parameters
                    .concat([null, {}, {}].slice(parameters.length - 1))
            ) as [
                Parameters<typeof validateDocumentUpdate>[0],
                Parameters<typeof validateDocumentUpdate>[1],
                Parameters<typeof validateDocumentUpdate>[2],
                Parameters<typeof validateDocumentUpdate>[3]
            ],
            modelConfiguration,
            models
        )).toStrictEqual(expected[updateStrategy])
    }
    /**
     * Supports delta debugging by reducing given tests to the one marked
     * with "only" or the ones before the one marked with "skip".
     * @param tests - Tests to adapt.
     * @returns Adapted tests.
     */
    const adaptTests = (tests: Array<AllowedTest>): Array<AllowedTest> =>
        /*
            Provides test only or skip all tests except specified one to
            support delta debugging when searching for failing test.
        */
        tests
            .filter((test: Array<unknown>) => {
                if (only || skip)
                    return false
                if (test[0] === 'only')
                    only = true
                if (test[0] === 'skip') {
                    skip = true
                    return false
                }
                return true
            })
            .filter((_test, index, tests) =>
                !only || index === tests.length - 1
            )
            .map((test: Array<unknown>) =>
                ['only', 'skip'].includes(test[0] as string) ?
                    test.slice(1) :
                    test
            ) as Array<AllowedTest>

    return {
        adaptTests, allowedTester, defaultModelConfiguration, forbiddenTester
    }
}
