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
    UPDATE_STRATEGIES,
    createValidationTesters,
    idName,
    specialNames,
    typeName
} from './environment'
// endregion
describe('databaseHelper', () => {
    for (const updateStrategy of UPDATE_STRATEGIES) {
        const {forbiddenTester} =
            createValidationTesters(updateStrategy)

        // region forbidden writes
        /// region property writable/mutable
        test.each([
            [
                [{[typeName]: 'Test', a: 'b'}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {writable: false}}}},
                'Readonly'
            ],
            [
                [
                    {[typeName]: 'Test', a: 'b'},
                    {[typeName]: 'Test', a: 'a'}
                ],
                {entities: {Test: {a: {writable: false}}}},
                'Readonly'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden property writable/mutable validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        /// region property existence
        test.each([
            // Not specified properties should result in an exception.
            [
                [{[typeName]: 'Test', a: 2}],
                {entities: {Test: {}}},
                'Property'
            ],
            /*
                Required fields have to be defined properly (not null or
                undefined).
            */
            [
                [{[typeName]: 'Test', a: null}],
                {entities: {Test: {a: {nullable: false}}}},
                'NotNull'
            ],
            [
                [{[typeName]: 'Test'}],
                {entities: {Test: {a: {nullable: false}}}},
                'MissingProperty'
            ],
            [
                [{[typeName]: 'Test'}, {[typeName]: 'Test', a: ''}],
                {entities: {Test: {a: {nullable: false}}}},
                updateStrategy === 'replace' ? 'MissingProperty' : 'NoChange'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden property existence validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        /// region property type
        test.each([
            // Properties have to be its specified type (string is default).
            [
                [{[typeName]: 'Test', a: 2}],
                {entities: {Test: {a: {}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: 'b'}],
                {entities: {Test: {a: {type: 'number'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: parseInt('a')}],
                {entities: {Test: {a: {type: 'number'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: 'b'}],
                {entities: {Test: {a: {type: 'integer'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: 2.2}],
                {entities: {Test: {a: {type: 'integer'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: 1}],
                {entities: {Test: {a: {type: 'boolean'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {Test: {a: {type: 'DateTime'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: new Date('a')}],
                {entities: {Test: {a: {type: 'DateTime'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: '1'}],
                {
                    entities: {
                        Test: {[specialNames.additional]: {type: 'number'}}
                    }
                },
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: '1'}],
                {
                    entities: {
                        Test: {
                            [specialNames.additional]: {
                                type: ['number', 'boolean', '2']
                            }
                        }
                    }
                },
                'PropertyType'
            ],
            // region array
            /// region type
            [
                [{[typeName]: 'Test', a: 2}],
                {entities: {Test: {a: {type: 'string[]'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: [2]}],
                {entities: {Test: {a: {type: 'string[]'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: ['b']}],
                {entities: {Test: {a: {type: 'number[]'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: [1]}],
                {entities: {Test: {a: {type: 'boolean[]'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: '[1]'}],
                {entities: {Test: {a: {type: 'DateTime'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: '["a"]'}],
                {entities: {Test: {a: {type: 'DateTime[]'}}}},
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: [{[typeName]: 'Test'}]}],
                {entities: {Test: {a: {type: 'Custom[]'}}}},
                'PropertyType'
            ],
            [
                [{
                    [typeName]: 'Test',
                    a: [{[typeName]: 'Custom'}, {[typeName]: 'Test'}]
                }],
                {entities: {Test: {a: {type: 'Custom[]'}}}},
                'PropertyType'
            ],
            /// endregion
            [
                [{[typeName]: 'Test', a: [{b: 2}]}],
                {entities: {Test: {a: {type: 'Test[]'}}}},
                ['NestedType', 'Property']
            ],
            [
                [{
                    [typeName]: 'Test',
                    a: [{[typeName]: 'Test', b: null}],
                    b: 'a'
                }],
                {
                    entities: {
                        Test: {a: {type: 'Test[]'}, b: {nullable: false}}
                    }
                },
                ['NestedType', 'NotNull']
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        a: [{[typeName]: 'Test', b: 'a'}]
                    },
                    {[typeName]: 'Test', a: [{[typeName]: 'Test', b: 'b'}]}
                ],
                {
                    entities: {
                        Test: {a: {type: 'Test[]', writable: false}, b: {}}
                    }
                },
                'Readonly'
            ],
            [
                [{
                    [typeName]: 'Test',
                    a: [4],
                    b: [{[typeName]: 'Test', a: [2]}]
                }],
                {
                    entities: {
                        Test: {
                            a: {type: 'number[]', minimum: 3},
                            b: {type: 'Test[]'}
                        }
                    }
                },
                ['NestedType', 'Minimum']
            ],
            [
                [{[typeName]: 'Test', a: [4]}],
                {
                    entities: {
                        Test: {a: {type: 'integer[]', minimumNumber: 2}}
                    }
                },
                'MinimumArrayLength'
            ],
            [
                [{[typeName]: 'Test', a: []}],
                {
                    entities: {
                        Test: {
                            a: {
                                emptyEqualsNull: false,
                                minimumNumber: 1,
                                type: 'integer[]'
                            }
                        }
                    }
                },
                'MinimumArrayLength'
            ],
            [
                [{[typeName]: 'Test', a: [1]}],
                {
                    entities: {
                        Test: {a: {type: 'integer[]', maximumNumber: 0}}
                    }
                },
                'MaximumArrayLength'
            ],
            [
                [{[typeName]: 'Test', a: [1, 2]}],
                {
                    entities: {
                        Test: {a: {type: 'integer[]', maximumNumber: 1}}
                    }
                },
                'MaximumArrayLength'
            ],
            [
                [{[typeName]: 'Test', a: [1, 2, 3]}],
                {entities: {Test: {a: {type: 'integer[]', maximumNumber: 2}}}},
                'MaximumArrayLength'
            ],
            [
                [{[typeName]: 'Test', a: [1]}],
                {
                    entities: {
                        Test: {
                            a: {
                                type: 'integer[]',
                                constraintExpression: {
                                    evaluation: 'newValue === 2'
                                }
                            }
                        }
                    }
                },
                'ConstraintExpression'
            ],
            [
                [{[typeName]: 'Test', a: [1]}],
                {
                    entities: {
                        Test: {
                            a: {
                                type: 'integer[]',
                                arrayConstraintExpression: {
                                    evaluation: 'newValue.length === 2'
                                }
                            }
                        }
                    }
                },
                'ArrayConstraintExpression'
            ],
            // endregion
            // region nested property
            /// region property type
            [
                [{[typeName]: 'Test', a: 1}],
                {entities: {Test: {a: {type: 'Test'}}}},
                'NestedType'
            ],
            [
                [{[typeName]: 'Test', a: null}],
                {entities: {Test: {a: {type: 'Test', nullable: false}}}},
                'NotNull'
            ],
            [
                [{[typeName]: 'Test', a: {type: 'Test'}}],
                {entities: {NotTest: {a: {type: 'Test'}}}},
                'Model'
            ],
            [
                [{
                    [typeName]: 'Test',
                    a: {b: 2},
                    b: 'a'
                }],
                {entities: {Test: {a: {type: 'Test'}, b: {}}}},
                ['NestedType', 'PropertyType']
            ],
            /// endregion
            /// region property existence
            [
                [{[typeName]: 'Test', a: {b: 2}}],
                {entities: {Test: {a: {type: 'Test'}}}},
                ['NestedType', 'Property']
            ],
            [
                [{[typeName]: 'Test', a: {b: null}, b: 'a'}],
                {entities: {Test: {a: {type: 'Test'}, b: {nullable: false}}}},
                ['NestedType', 'NotNull']
            ],
            [
                [{[typeName]: 'Test', a: {[typeName]: 'Test'}, b: 'a'}],
                {entities: {Test: {a: {type: 'Test'}, b: {nullable: false}}}},
                ['NestedType', 'MissingProperty']
            ],
            /// endregion
            /// region property readonly
            [
                [
                    {[typeName]: 'Test', a: {b: 'a'}},
                    {[typeName]: 'Test', a: {b: 'b'}}
                ],
                {entities: {Test: {a: {type: 'Test'}, b: {writable: false}}}},
                ['NestedType', 'Readonly']
            ],
            [
                [
                    {[typeName]: 'Test', a: {b: 'a'}},
                    {[typeName]: 'Test', a: {b: 'b'}}
                ],
                {entities: {Test: {a: {type: 'Test'}, b: {mutable: false}}}},
                ['NestedType', 'Immutable']
            ],
            [
                [
                    {[typeName]: 'Test', a: {b: 'a'}},
                    {[typeName]: 'Test'}
                ],
                {entities: {Test: {a: {type: 'Test'}, b: {writable: false}}}},
                ['NestedType', 'Readonly']
            ],
            [
                [
                    {[typeName]: 'Test', a: {b: 'a'}},
                    {[typeName]: 'Test', a: {b: 'b'}},
                    {},
                    {}
                ],
                {entities: {
                    Test: {a: {type: 'Test', writable: false}, b: {}}}
                },
                'Readonly'
            ],
            /// endregion
            /// region property range
            [
                [{[typeName]: 'Test', a: 4, b: {a: 2}}],
                {
                    entities: {
                        Test: {
                            a: {type: ['number', 'string'], minimum: 3},
                            b: {type: 'Test'}
                        }
                    }
                },
                ['NestedType', 'Minimum']
            ],
            [
                [{[typeName]: 'Test', a: '1', b: {a: '12'}}],
                {entities: {Test: {a: {maximumLength: 1}, b: {type: 'Test'}}}},
                ['NestedType', 'MaximalLength']
            ],
            /// endregion
            /// region property pattern
            [
                [{[typeName]: 'Test', b: {a: 'b'}}],
                {entities: {Test: {a: {pattern: 'a'}, b: {type: 'Test'}}}},
                ['NestedType', 'PatternMatch']

            ],
            [
                [{[typeName]: 'Test', b: {a: 'a'}}],
                {
                    entities: {
                        Test: {a: {invertedPattern: 'a'}, b: {type: 'Test'}}
                    }
                },
                ['NestedType', 'InvertedPatternMatch']
            ],
            /// endregion
            /// region property constraint
            [
                [{[typeName]: 'Test', a: 'b', b: {a: 'a'}}],
                {
                    entities: {
                        Test: {
                            a: {
                                constraintExpression: {
                                    evaluation: 'newValue === "b"'
                                }
                            },
                            b: {type: 'Test'}
                        }
                    }
                },
                ['NestedType', 'ConstraintExpression']
            ],
            [
                [{[typeName]: 'Test', a: 'b', b: {a: 'a'}}],
                {
                    entities: {
                        Test: {
                            a: {
                                constraintExpression: {
                                    evaluation: 'newValue === "b"'
                                }
                            },
                            b: {type: 'Test'}
                        }
                    }
                },
                ['NestedType', 'ConstraintExpression']
            ],
            /// endregion
            // endregion
            [
                [{[typeName]: 'Test1', a: 1}],
                {
                    entities: {
                        Test1: {a: {type: 'foreignKey:Test2'}},
                        Test2: {[idName]: {type: 'string'}}
                    }
                },
                'PropertyType'
            ],
            [
                [{[typeName]: 'Test', a: 1}],
                {entities: {Test: {a: {type: 2}}}},
                'PropertyType'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden property type validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        /// region property range
        test.each([
            // Values have to be in their specified range.
            [
                [{[typeName]: 'Test', a: 2}],
                {entities: {Test: {a: {type: 'number', minimum: 3}}}},
                'Minimum'
            ],
            [
                [{[typeName]: 'Test', a: 1.1}],
                {entities: {Test: {a: {type: 'number', maximum: 1}}}},
                'Maximum'
            ],
            [
                [{[typeName]: 'Test', a: 2}],
                {entities: {Test: {a: {type: 'integer', maximum: 1}}}},
                'Maximum'
            ],
            [
                [{[typeName]: 'Test', a: '12'}],
                {entities: {Test: {a: {minimumLength: 3}}}},
                'MinimalLength'
            ],
            [
                [{[typeName]: 'Test', a: '12'}],
                {entities: {Test: {a: {maximumLength: 1}}}},
                'MaximalLength'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden property range validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        /// region selection
        test.each([
            // Values have to be in their specified limits.
            [
                [{[typeName]: 'Test', a: 2}],
                {entities: {Test: {a: {selection: [], type: 'number'}}}},
                'Selection'
            ],
            [
                [{[typeName]: 'Test', a: 2}],
                {entities: {Test: {a: {selection: [1], type: 'number'}}}},
                'Selection'
            ],
            [
                [{[typeName]: 'Test', a: 2}],
                {
                    entities: {
                        Test: {
                            a: {
                                selection: [1, 3], type: 'integer'
                            }
                        }
                    }
                },
                'Selection'
            ],
            [
                [{[typeName]: 'Test', a: '2'}],
                {
                    entities: {
                        Test: {
                            a: {
                                selection: {'1': 'a', '3': 'c'}, type: 'string'
                            }
                        }
                    }
                },
                'Selection'
            ],
            [
                [{[typeName]: 'Test', a: 2}],
                {
                    entities: {
                        Test: {
                            a: {
                                selection: [
                                    {label: 'a', value: 1}, {
                                        label: 'c',
                                        value: 3
                                    }
                                ],
                                type: 'number'
                            }
                        }
                    }
                },
                'Selection'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden selection validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        /// region property pattern
        test.each([
            // Values have to match their specified pattern.
            [
                [{[typeName]: 'Test', a: 'b'}],
                {entities: {Test: {a: {pattern: 'a'}}}},
                'PatternMatch'
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {Test: {a: {invertedPattern: 'a'}}}},
                'InvertedPatternMatch'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden property pattern validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        /// region property constraint
        test.each([
            /*
                Values have to satisfy their constraints so a given constraint
                expression has to resolve to "true".
            */
            [
                [{[typeName]: 'Test', a: 'b'}],
                {
                    entities: {
                        Test: {
                            a: {constraintExpression: {evaluation: 'false'}}
                        }
                    }
                },
                'ConstraintExpression'
            ],
            [
                [{[typeName]: 'Test', a: 'b'}],
                {
                    entities: {
                        Test: {
                            a: {
                                constraintExecution: {
                                    evaluation: 'return false'
                                }
                            }
                        }
                    }
                },
                'ConstraintExecution'
            ],
            [
                [{[typeName]: 'Test', a: 'b'}],
                {
                    entities: {
                        Test: {a: {constraintExpression: {evaluation: '+'}}}
                    }
                },
                'Compilation'
            ],
            [
                [{[typeName]: 'Test', a: 'b'}],
                {
                    entities: {
                        Test: {
                            a: {
                                constraintExpression: {
                                    evaluation: 'undefinedVariableName'
                                }
                            }
                        }
                    }
                },
                'Runtime'
            ],
            [
                [{[typeName]: 'Test', a: 'b'}],
                {
                    entities: {
                        Test: {
                            a: {
                                constraintExecution: {
                                    evaluation: 'return undefinedVariableName'
                                }
                            }
                        }
                    }
                },
                'Runtime'
            ],
            [
                [{[typeName]: 'Test', a: 'b'}],
                {
                    entities: {
                        Test: {
                            a: {
                                constraintExpression: {
                                    evaluation: 'newValue === "a"'
                                }
                            }
                        }
                    }
                },
                'ConstraintExpression'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden property constraint validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        // endregion
    }
})
