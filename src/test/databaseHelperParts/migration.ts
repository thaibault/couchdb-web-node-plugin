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
import type {PlainObject} from 'clientnode'

import type {
    BaseModel,
    ModelConfiguration,
    PartialFullDocument
} from '../../type'

import {copy, extend} from 'clientnode'

import {describe, expect, test} from '@jest/globals'

import {validateDocumentUpdate} from '../../databaseHelper'
import {applyModelsInheritance} from '../../helper'

import {
    attachmentName,
    configuration,
    specialNames,
    typeName
} from './environment'
// endregion
describe('databaseHelper', () => {
    /// region migration writes
    test.each([
        // Remove obsolete properties.
        [
            {[typeName]: 'Test'},
            {[typeName]: 'Test', a: 2},
            {entities: {Test: {}}}
        ],
        // Create missing properties with default value.
        [
            {[typeName]: 'Test', a: '2'},
            {[typeName]: 'Test'},
            {entities: {Test: {a: {default: '2'}}}}
        ],
        // Do not change valid properties.
        [
            {[typeName]: 'Test', a: '2'},
            {[typeName]: 'Test', a: '2'},
            {entities: {Test: {a: {}}}}
        ],
        // Ignore wrong specified non required properties in old document.
        [
            {[typeName]: 'Test', b: 'b'},
            {[typeName]: 'Test', b: 'b'},
            {entities: {Test: {a: {}, b: {}}}},
            {[typeName]: 'Test', a: 1}
        ],
        // Ignore not specified properties in old document.
        [
            {[typeName]: 'Test'},
            {[typeName]: 'Test'},
            {entities: {Test: {}}},
            {[typeName]: 'Test', a: 1}
        ],
        // Set property to default value if explicitly set to "null".
        [
            {[typeName]: 'Test', a: '2'},
            {[typeName]: 'Test', a: null},
            {entities: {Test: {a: {default: '2'}}}}
        ],
        /*
            Set property to default value if explicitly set to "null" by
            ignoring maybe existing old documents value.
        */
        [
            {[typeName]: 'Test', a: '2'},
            {[typeName]: 'Test', a: null},
            {entities: {Test: {a: {default: '2'}}}},
            {[typeName]: 'Test', a: '1'}
        ],
        /*
            Set property to default value if property is missing which has a
            specified default (string) value.
        */
        [
            {[typeName]: 'Test', a: '2'},
            {[typeName]: 'Test'},
            {entities: {Test: {a: {default: '2'}}}},
            {[typeName]: 'Test', a: '1'}
        ],
        /*
            Set property to default value if property is missing which has a
            specified default value and remove not existing properties.
        */
        [
            {[typeName]: 'Test', a: '2'},
            {[typeName]: 'Test', b: '3'},
            {entities: {Test: {a: {default: '2'}}}},
            {[typeName]: 'Test', a: '1'}
        ],
        /*
            Set property to default value if property is missing which has a
            specified default (number) value.
        */
        [
            {[typeName]: 'Test', a: 2},
            {[typeName]: 'Test'},
            {entities: {Test: {a: {default: 2, type: 'number'}}}}
        ],
        /*
            Set property to default value if property is missing which has a
            specified default (any) value.
        */
        [
            {[typeName]: 'Test', a: 2},
            {[typeName]: 'Test'},
            {entities: {Test: {a: {default: 2, type: 'any'}}}}
        ],
        /*
            Set property to default value if property is missing which has a
            specified default value (where on is any).
        */
        [
            {[typeName]: 'Test', a: 2},
            {[typeName]: 'Test'},
            {entities: {Test: {a: {default: 2, type: ['any']}}}}
        ],
        /*
            Set property to default value if property is missing which has a
            specified default value (where a selection of types is provided).
        */
        [
            {[typeName]: 'Test', a: 2},
            {[typeName]: 'Test'},
            {entities: {Test: {a: {default: 2, type: ['any', 'boolean']}}}}
        ],
        [
            {[typeName]: 'Test', a: 2},
            {[typeName]: 'Test'},
            {entities: {Test: {a: {default: 2, type: ['number', 'boolean']}}}}
        ],
        // Migrate model type if old one is provided.
        [
            {[typeName]: 'Test'},
            {[typeName]: 'OldTest'},
            {entities: {Test: {[specialNames.oldType]: 'OldTest'}}}
        ],
        // Migrate nested property model type if old one is provided.
        [
            {[typeName]: 'Test', a: {b: 'b'}},
            {[typeName]: 'Test', a: {b: 'b'}},
            {entities: {Test: {
                a: {type: 'Test'},
                [specialNames.oldType]: 'OldTest',
                b: {}
            }}}
        ],
        // Migrate nested array model type if old one is provided.
        [
            {[typeName]: 'Test', a: [{b: 'b'}]},
            {[typeName]: 'Test', a: [{[typeName]: 'OldTest', b: 'b'}]},
            {entities: {Test: {
                a: {type: 'Test[]'},
                [specialNames.oldType]: 'OldTest',
                b: {}
            }}}
        ],
        // Migrate nested array property model type if old one is provided.
        [
            {[typeName]: 'Test', a: [{a: [{b: 'b'}]}]},
            {
                [typeName]: 'Test',
                a: [{
                    [typeName]: 'Test',
                    a: [{[typeName]: 'OldTest', b: 'b'}]
                }]
            },
            {entities: {Test: {
                a: {type: 'Test[]'},
                [specialNames.oldType]: 'OldTest',
                b: {}
            }}}
        ],
        // Migrate property names if old name is provided.
        [
            {[typeName]: 'Test', b: 'a'},
            {[typeName]: 'Test', a: 'a'},
            {entities: {Test: {b: {oldName: 'a'}}}}
        ],
        // Ignore not specified attachment properties in old document.
        [
            {[typeName]: 'Test', b: 'b'},
            {[typeName]: 'Test', b: 'b'},
            {entities: {Test: {b: {}}}},
            {[typeName]: 'Test', [attachmentName]: {}}
        ],
        [
            {[typeName]: 'Test', b: 'b'},
            {[typeName]: 'Test', b: 'b'},
            {entities: {Test: {b: {}}}},
            {
                [typeName]: 'Test',
                [attachmentName]: {
                    // eslint-disable-next-line camelcase
                    test: {data: '', content_type: 'text/plain'}
                }
            }
        ],
        /*
            Set attachment to a default one if it is missing and has a
            specified default one.
        */
        [
            {[typeName]: 'Test'},
            {[typeName]: 'Test'},
            {entities: {Test: {[attachmentName]: {test: {default: {test: {
                // eslint-disable-next-line camelcase
                data: '', content_type: 'text/plain'
            }}}}}}},
            {
                [typeName]: 'Test',
                [attachmentName]: {test: {
                    // eslint-disable-next-line camelcase
                    data: '', content_type: 'text/plain'
                }}
            }
        ]
    ])(
        '%#. validateDocumentUpdate(%p, ...) === %p (with update strategy "' +
        'migration")',
        (
            expected: PartialFullDocument,
            newDocument: PartialFullDocument,
            modelConfiguration: PlainObject,
            oldDocument: null | PartialFullDocument = null
        ): void => {
            const defaultModelConfiguration: ModelConfiguration = {
                ...copy(configuration.couchdb.model),
                updateStrategy: 'migrate'
            }

            for (const propertyName of Object.keys(
                defaultModelConfiguration.entities._base
            ))
                if (propertyName !== typeName)
                    delete defaultModelConfiguration.entities._base[
                        propertyName as keyof BaseModel
                    ]

            const models = applyModelsInheritance(extend(
                true,
                copy(defaultModelConfiguration),
                modelConfiguration as Partial<ModelConfiguration>
            ))
            const testModelConfiguration: ModelConfiguration = extend(
                true,
                copy(defaultModelConfiguration),
                modelConfiguration as Partial<ModelConfiguration>
            )

            delete (
                testModelConfiguration.property as
                    Partial<ModelConfiguration['property']>
            ).defaultDefinition
            delete (testModelConfiguration as Partial<ModelConfiguration>)
                .entities

            expect(validateDocumentUpdate(
                newDocument,
                oldDocument,
                {},
                {},
                testModelConfiguration,
                models
            )).toStrictEqual(expected)
        }
    )
    /// endregion
})
