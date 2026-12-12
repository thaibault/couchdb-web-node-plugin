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
import {describe, test} from '@jest/globals'

import type {ForbiddenTest} from './environment'
import {
    ADMIN_USER_CONTEXT,
    UPDATE_STRATEGIES,
    attachmentName,
    createValidationTesters,
    revisionName,
    specialNames,
    typeName
} from './environment'
// endregion
describe('databaseHelper', () => {
    for (const updateStrategy of UPDATE_STRATEGIES) {
        const {forbiddenTester} =
            createValidationTesters(updateStrategy)

        // region forbidden writes
        /// region general environment
        test.each([
            /*
                Get an exception if an expected previous document does not
                exist (or has no revision).
            */
            [
                [{[typeName]: 'Test', [revisionName]: '0-latest'}, null],
                'Revision'
            ],
            [
                [{[typeName]: 'Test', [revisionName]: '0-latest'}, {}],
                'Revision'
            ],
            [
                [
                    {[typeName]: 'Test', [revisionName]: '0-latest'},
                    {[typeName]: 'Test'}
                ],
                'Revision'
            ],
            // Ignore updates for already deleted documents.
            [
                [{
                    [typeName]: 'Test',
                    [specialNames.ignoreIfNoOldDocument]: true
                }],
                {entities: {Test: {}}},
                'NoChange'
            ],
            /*
                Ignoring an update of an already removed nested document
                results in no change if nothing else changed.
            */
            [
                [
                    {
                        [typeName]: 'Test',
                        a: {[specialNames.ignoreIfNoOldDocument]: true},
                        z: 'z'
                    },
                    {[typeName]: 'Test', z: 'z'}
                ],
                {entities: {
                    Nested: {b: {nullable: true}},
                    Test: {a: {type: 'Nested'}, z: {nullable: true}}
                }},
                'NoChange'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden general environment validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        /// region update strategy authorization
        test.each([
            // Only administrators are allowed to request "migrate" strategy.
            [
                [{
                    [typeName]: 'Test',
                    [specialNames.updateStrategy]: 'migrate'
                }],
                {entities: {Test: {a: {nullable: true}}}},
                'Unauthorized'
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        [specialNames.updateStrategy]: 'migrate'
                    },
                    null,
                    {name: 'user', roles: ['member']}
                ],
                {entities: {Test: {a: {nullable: true}}}},
                'Unauthorized'
            ],
            // Non administrators can not change immutable properties this way.
            [
                [
                    {
                        [typeName]: 'Test',
                        [specialNames.updateStrategy]: 'migrate',
                        a: '2'
                    },
                    {[typeName]: 'Test', a: '1'},
                    {name: 'user', roles: ['member']}
                ],
                {entities: {Test: {a: {mutable: false}}}},
                'Unauthorized'
            ],
            // Nested documents can not request the "migrate" strategy either.
            [
                [{
                    [typeName]: 'Test',
                    a: {
                        [typeName]: 'Nested',
                        [specialNames.updateStrategy]: 'migrate',
                        b: 'b'
                    }
                }],
                {entities: {
                    Nested: {b: {}},
                    Test: {a: {type: 'Nested'}}
                }},
                ['NestedType', 'Unauthorized']
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden update strategy validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        /// region changes
        test.each([
            /*
                Get an exception if nothing really changes. Those database
                requests should be avoided by the application to improve
                performance and avoiding have useless document revisions.
            */
            [
                [{[typeName]: 'Test'}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {}}}},
                'NoChange'
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        [specialNames.updateStrategy]: 'migrate'
                    },
                    {[typeName]: 'Test'},
                    ADMIN_USER_CONTEXT
                ],
                {entities: {Test: {a: {}}}},
                'NoChange'
            ],
            /*
                Empty values should be normalized according and identified as
                nothing really changes.
            */
            [
                [
                    {
                        [typeName]: 'Test',
                        [specialNames.updateStrategy]: 'migrate',
                        a: ''
                    },
                    {[typeName]: 'Test', a: ''},
                    ADMIN_USER_CONTEXT
                ],
                {entities: {Test: {a: {emptyEqualsNull: false}}}},
                'NoChange'
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        [specialNames.updateStrategy]: 'migrate',
                        a: ''
                    },
                    {[typeName]: 'Test'},
                    ADMIN_USER_CONTEXT
                ],
                {entities: {Test: {a: {}}}},
                'NoChange'
            ],
            [
                [
                    {
                        [specialNames.updateStrategy]: 'migrate',
                        [typeName]: 'Test'
                    },
                    {[typeName]: 'Test'},
                    ADMIN_USER_CONTEXT
                ],
                {entities: {Test: {[attachmentName]: {a: {}}}}},
                'NoChange'
            ],
            /*
                Equal existing and new values should not trigger a new document
                revision.
            */
            [
                [{[typeName]: 'Test', a: '2'}, {[typeName]: 'Test', a: '2'}],
                {entities: {Test: {a: {}}}},
                'NoChange'
            ],
            /*
                Normalized equal existing and new values should not trigger a
                new document revision.
            */
            [
                [
                    {[typeName]: 'Test', a: 'a '},
                    {[typeName]: 'Test', a: 'a'}
                ],
                {entities: {Test: {a: {}}}},
                'NoChange'
            ],
            [
                [{[typeName]: 'Test', a: []}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {type: 'integer[]'}}}},
                'NoChange'
            ],
            [
                [{[typeName]: 'Test', a: []}, {[typeName]: 'Test', a: []}],
                {
                    entities: {
                        Test: {
                            a: {
                                type: 'integer[]', emptyEqualsNull: false
                            }
                        }
                    }
                },
                'NoChange'
            ],
            [
                [
                    {[typeName]: 'Test', a: [1, 2]},
                    {[typeName]: 'Test', a: [1, 2]}
                ],
                {entities: {Test: {a: {type: 'integer[]'}}}},
                'NoChange'
            ],
            [
                [
                    {[typeName]: 'Test', a: {b: 1}},
                    {[typeName]: 'Test', a: {b: 1}}
                ],
                {entities: {Test: {a: {type: {b: 1}}}}},
                'NoChange'
            ],
            [
                [
                    {[typeName]: 'Test', a: {[typeName]: '_test', b: 1}},
                    {[typeName]: 'Test', a: {b: 1}}
                ],
                {
                    entities: {
                        _test: {b: {type: 'number'}},
                        Test: {a: {type: '_test'}}
                    }
                },
                'NoChange'
            ],
            [
                [
                    {[typeName]: 'Test', a: new Date(0)},
                    {[typeName]: 'Test', a: 0}
                ],
                {entities: {Test: {a: {type: 'DateTime'}}}},
                'NoChange'
            ],
            [
                [{[typeName]: 'Test', _deleted: true}],
                {entities: {Test: {}}},
                'NoChange'
            ],
            [
                [{[typeName]: 'Test'}, {[typeName]: 'Test', a: '1'}],
                {entities: {Test: {a: {}}}},
                updateStrategy === 'replace' ?
                    {[typeName]: 'Test'} :
                    'NoChange'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden changes validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        /// region model
        test.each([
            // No specified type should result in an exception.
            [[{}, {}], 'Type'],
            /*
                Am explicit type name has to follow the convention (have to
                start with an uppercase character).
            */
            [[{[typeName]: 'test'}], 'TypeName'],
            [[{[typeName]: '_test'}], 'TypeName'],
            // A given type has to be specified.
            [[{[typeName]: 'Test'}], 'Model'],
            /*
                A valid specified type which will be changed to an invalid one
                (on update trigger) should result in an exception.
            */
            [
                [{[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            [specialNames.create.execution]: `
                        newDocument['${typeName}'] = '_test'
                        return newDocument
                    `
                        }
                    }
                },
                'TypeName'
            ],
            [
                [{[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            [specialNames.create.expression]: `
                        (newDocument['${typeName}'] = '_test') &&
                        newDocument
                    `
                        }
                    }
                },
                'TypeName'
            ],
            [
                [{[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            [specialNames.update.execution]: `
                        newDocument['${typeName}'] = '_test'
                        return newDocument
                    `
                        }
                    }
                },
                'TypeName'
            ],
            [
                [{[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            [specialNames.update.expression]: `
                        (newDocument['${typeName}'] = '_test') &&
                        newDocument
                    `
                        }
                    }
                },
                'TypeName'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden model validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        /// region hooks
        test.each([
            // region on create
            /*
                Syntactically invalid create expressions should lead to an
                exception.
            */
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {a: {createExpression: '+'}}}},
                'Compilation'
            ],
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {a: {createExecution: 'return +'}}}},
                'Compilation'
            ],
            /*
                Runtime errors during running create expressions should lead to
                an exception.
            */
            [
                [{[typeName]: 'Test', a: ''}],
                {
                    entities: {
                        Test: {a: {createExpression: 'undefinedVariableName'}}
                    }
                },
                'Runtime'
            ],
            [
                [{[typeName]: 'Test', a: ''}],
                {
                    entities: {
                        Test: {
                            a: {
                                createExecution: 'return undefinedVariableName'
                            }
                        }
                    }
                },
                'Runtime'
            ],
            // endregion
            // region on update
            /*
                Syntactically invalid update expressions should lead to an
                exception.
            */
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {a: {updateExpression: '+'}}}},
                'Compilation'
            ],
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {a: {updateExecution: 'return +'}}}},
                'Compilation'
            ],
            /*
                Runtime errors during running create expressions should lead to
                an exception.
            */
            [
                [{[typeName]: 'Test', a: ''}],
                {
                    entities: {
                        Test: {a: {updateExpression: 'undefinedVariableName'}}
                    }
                },
                'Runtime'
            ],
            [
                [{[typeName]: 'Test', a: ''}],
                {
                    entities: {
                        Test: {
                            a: {
                                updateExecution: 'return undefinedVariableName'
                            }
                        }
                    }
                },
                'Runtime'
            ],
            // endregion
            // region document hooks
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {
                    [specialNames.create.execution]: 'return +', a: {}
                }}},
                'Compilation'
            ],
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {
                    [specialNames.create.execution]:
                        'return undefinedVariableName',
                    a: {}
                }}},
                'Runtime'
            ],
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {
                    [specialNames.update.expression]: '+', a: {}
                }}},
                'Compilation'
            ],
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {
                    [specialNames.update.execution]:
                        'return undefinedVariableName',
                    a: {}
                }}},
                'Runtime'
            ],
            // A changed model type has to satisfy its new model.
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {
                    Other: {x: {nullable: false}},
                    Test: {
                        [specialNames.create.expression]:
                            `({...newDocument, [typeName]: 'Other'})`,
                        a: {}
                    }
                }},
                'MissingProperty'
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {
                    Other: {},
                    Test: {
                        [specialNames.update.expression]:
                            `({...newDocument, [typeName]: 'Other'})`,
                        a: {}
                    }
                }},
                'Property'
            ],
            [
                [{[typeName]: 'Test'}],
                {entities: {
                    Other: {[specialNames.create.expression]:
                        `({...newDocument, [typeName]: 'Test'})`
                    },
                    Test: {[specialNames.create.expression]:
                        `({...newDocument, [typeName]: 'Other'})`
                    }
                }},
                'ModelTypeCycle'
            ]
            // endregion
        ] as Array<ForbiddenTest>)(
            '%#. forbidden hooks validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        /// region constraint
        test.each([
            /*
                Models have to satisfy their constraints so a given constraint
                expression has to resolve to "true".
            */
            [
                [{[typeName]: 'Test', a: 'a', b: 'b'}],
                {
                    entities: {
                        Test: {
                            _constraintExpressions: [{evaluation: 'false'}],
                            a: {},
                            b: {}
                        }
                    }
                },
                'ConstraintExpressions'
            ],
            [
                [{[typeName]: 'Test', a: 'a', b: 'b'}],
                {
                    entities: {
                        Test: {
                            _constraintExecutions: [
                                {evaluation: 'return false'}
                            ],
                            a: {},
                            b: {}
                        }
                    }
                },
                'ConstraintExecutions'
            ],
            [
                [{[typeName]: 'Test', a: 'a', b: 'b'}],
                {
                    entities: {
                        Test: {
                            _constraintExecutions: [{
                                description: '`Fails always!`',
                                evaluation: 'return false'
                            }],
                            a: {},
                            b: {}
                        }
                    }
                },
                'ConstraintExecutions'
            ],
            [
                [{[typeName]: 'Test', a: 'a', b: 'b'}],
                {
                    entities: {
                        Test: {
                            _constraintExecutions: [{
                                description: '`a: ${newDocument.a} failed!`',
                                evaluation:
                                    'return newDocument.a === newDocument.b'
                            }],
                            a: {},
                            b: {}
                        }
                    }
                },
                'ConstraintExecutions'
            ],
            // Invalid or failing constraint code should lead to an exception.
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {Test: {
                    _constraintExpressions: [{evaluation: '+'}], a: {}
                }}},
                'Compilation'
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {Test: {
                    _constraintExecutions: [
                        {evaluation: 'return undefinedVariableName'}
                    ],
                    a: {}
                }}},
                'Runtime'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden constraint validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        // endregion
    }
})
