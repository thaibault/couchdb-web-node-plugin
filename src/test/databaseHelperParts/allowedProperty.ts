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

import {
    UPDATE_STRATEGIES,
    attachmentName,
    createValidationTesters,
    idName,
    specialNames,
    typeName
} from './environment'
// endregion
describe('databaseHelper', () => {
    for (const updateStrategy of UPDATE_STRATEGIES) {
        const {adaptTests, allowedTester} =
            createValidationTesters(updateStrategy)

        // region allowed writes
        /// region property writable/mutable
        test.each(adaptTests([
            [
                [
                    {[typeName]: 'Test', a: 'b', b: ''},
                    {[typeName]: 'Test', a: 'b'}
                ],
                {
                    entities: {
                        Test: {
                            a: {writable: false}, b: {
                                emptyEqualsNull: false
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 'b', b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: 'b', b: ''}
                }
            ],
            [
                [
                    {[typeName]: 'Test', b: ''},
                    {[typeName]: 'Test'}
                ],
                {
                    entities: {
                        Test: {
                            a: {writable: false},
                            b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', b: ''}
                }
            ],
            [
                [{[typeName]: 'Test', a: '2'}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {mutable: false}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '2'},
                    incremental: {a: '2'},
                    replace: {[typeName]: 'Test', a: '2'}
                }
            ]
        ]))(
            '%#. allowed property writable/mutable validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        /// region property existence
        test.each(adaptTests([
            [
                [
                    {[typeName]: 'Test', a: null},
                    {[typeName]: 'Test', a: ''}
                ],
                {entities: {Test: {a: {emptyEqualsNull: false}}}},
                {
                    fillUp: {[typeName]: 'Test'},
                    incremental: {a: null},
                    replace: {[typeName]: 'Test'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: ''},
                    {[typeName]: 'Test', a: 'old'}
                ],
                {entities: {Test: {a: {emptyEqualsNull: false}}}},
                {
                    fillUp: {[typeName]: 'Test', a: ''},
                    incremental: {a: ''},
                    replace: {[typeName]: 'Test', a: ''}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: ''},
                    {[typeName]: 'Test', a: 'old'}
                ],
                {entities: {Test: {a: {emptyEqualsNull: true}}}},
                {
                    fillUp: {[typeName]: 'Test'},
                    incremental: {a: null},
                    replace: {[typeName]: 'Test'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 2}],
                {entities: {Test: {a: {type: 'number'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 2},
                    incremental: {[typeName]: 'Test', a: 2},
                    replace: {[typeName]: 'Test', a: 2}
                }
            ],
            [
                [{[typeName]: 'Test', a: null}],
                {entities: {Test: {a: {}}}},
                {
                    fillUp: {[typeName]: 'Test'},
                    incremental: {[typeName]: 'Test'},
                    replace: {[typeName]: 'Test'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {Test: {a: {nullable: false}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 'a'},
                    incremental: {[typeName]: 'Test', a: 'a'},
                    replace: {[typeName]: 'Test', a: 'a'}
                }
            ],
            [
                [{[typeName]: 'Test'}],
                {entities: {Test: {a: {default: '2', nullable: false}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '2'},
                    incremental: {[typeName]: 'Test', a: '2'},
                    replace: {[typeName]: 'Test', a: '2'}
                }
            ],
            [
                [{[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                test: {
                                    default: {
                                        test: {
                                            /* eslint-disable camelcase */
                                            data: '',
                                            content_type: 'text/plain'
                                            /* eslint-enable camelcase */
                                        }
                                    },
                                    nullable: false
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                data: '', content_type: 'text/plain'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    incremental: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                data: '', content_type: 'text/plain'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                data: '', content_type: 'text/plain'
                                /* eslint-enable camelcase */
                            }
                        }
                    }
                }
            ]
        ]))(
            '%#. allowed property existence validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        /// region property type
        test.each(adaptTests([
            [
                [
                    {[typeName]: 'Test', a: '2 ', b: ''},
                    {[typeName]: 'Test', a: '2'}
                ],
                {entities: {Test: {a: {}, b: {emptyEqualsNull: false}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '2', b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: '2', b: ''}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: '2 '},
                    {[typeName]: 'Test', a: '2'}
                ],
                {entities: {Test: {a: {trim: false}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '2 '},
                    incremental: {a: '2 '},
                    replace: {[typeName]: 'Test', a: '2 '}
                }
            ],
            [
                [{[typeName]: 'Test', a: 3}, {[typeName]: 'Test', a: 2}],
                {entities: {Test: {a: {type: 'integer'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 3},
                    incremental: {a: 3},
                    replace: {[typeName]: 'Test', a: 3}
                }
            ],
            [
                [{[typeName]: 'Test', a: 2.2}, {[typeName]: 'Test', a: 2}],
                {entities: {Test: {a: {type: 'number'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 2.2},
                    incremental: {a: 2.2},
                    replace: {[typeName]: 'Test', a: 2.2}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: true, b: ''},
                    {[typeName]: 'Test', a: true}
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'boolean'}, b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: true, b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: true, b: ''}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: 1, b: ''},
                    {[typeName]: 'Test', a: 1}
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'DateTime'},
                            b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 1, b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: 1, b: ''}
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        a: new Date(1970, 0, 1, 0, -1 * (
                            new Date(1970, 0, 1)
                        ).getTimezoneOffset()),
                        b: ''
                    },
                    {
                        [typeName]: 'Test',
                        a: new Date(1970, 0, 1, 0, -1 * (new Date(
                            1970, 0, 1
                        )).getTimezoneOffset())
                    }
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'DateTime'}, b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 0, b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: 0, b: ''}
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        a: (new Date(1970, 0, 1, 0, -1 * (new Date(
                            1970, 0, 1
                        )).getTimezoneOffset())).toUTCString(),
                        b: ''
                    },
                    {
                        [typeName]: 'Test',
                        a: (new Date(1970, 0, 1, 0, -1 * (new Date(
                            1970, 0, 1
                        )).getTimezoneOffset())).toUTCString()
                    }
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'DateTime'}, b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 0, b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: 0, b: ''}
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        a: new Date(1970, 0, 1, 0, -1 * (new Date(
                            1970, 0, 1
                        )).getTimezoneOffset()).toLocaleString(),
                        b: ''
                    },
                    {
                        [typeName]: 'Test',
                        a: new Date(1970, 0, 1, 0, -1 * (new Date(
                            1970, 0, 1
                        )).getTimezoneOffset()).toLocaleString()
                    }
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'DateTime'},
                            b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 0, b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: 0, b: ''}
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        a: new Date(1970, 0, 1, 0, -1 * (new Date(
                            1970, 0, 1
                        )).getTimezoneOffset(), 1, 0),
                        b: ''
                    },
                    {
                        [typeName]: 'Test',
                        a: new Date(1970, 0, 1, 0, -1 * (new Date(
                            1970, 0, 1
                        )).getTimezoneOffset(), 1, 0)
                    }
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'DateTime'},
                            b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 1, b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: 1, b: ''}
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        a: new Date(1970, 0, 1, 0, -1 * (new Date(
                            1970, 0, 1
                        )).getTimezoneOffset(), 2).toUTCString(),
                        b: ''
                    },
                    {
                        [typeName]: 'Test',
                        a: new Date(1970, 0, 1, 0, -1 * (new Date(
                            1970, 0, 1
                        )).getTimezoneOffset(), 2).toUTCString()
                    }
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'DateTime'},
                            b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 2, b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: 2, b: ''}
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        a: new Date(1970, 0, 1, 5, -1 * (new Date(
                            1970, 0, 1
                        )).getTimezoneOffset(), 2).toISOString(),
                        b: ''
                    },
                    {
                        [typeName]: 'Test',
                        a: new Date(1970, 0, 1, 5, -1 * (new Date(
                            1970, 0, 1
                        )).getTimezoneOffset(), 2).toISOString()
                    }
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'DateTime'},
                            b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 5 * 60 ** 2 + 2, b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: 5 * 60 ** 2 + 2, b: ''}
                }
            ],
            [
                [{[typeName]: 'Test', a: 2, b: ''}],
                {
                    entities: {
                        Test: {
                            [specialNames.additional]: {
                                type: 'any', emptyEqualsNull: false
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 2, b: ''},
                    incremental: {[typeName]: 'Test', a: 2, b: ''},
                    replace: {[typeName]: 'Test', a: 2, b: ''}
                }
            ],
            [
                [{[typeName]: 'Test', a: '2', b: ''}],
                {
                    entities: {
                        Test: {
                            [specialNames.additional]: {
                                emptyEqualsNull: false
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: '2', b: ''},
                    incremental: {[typeName]: 'Test', a: '2', b: ''},
                    replace: {[typeName]: 'Test', a: '2', b: ''}
                }
            ],
            // region array
            [
                [
                    {[typeName]: 'Test', a: ['2'], b: ''},
                    {[typeName]: 'Test', a: ['2']}
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'string[]'}, b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: ['2'], b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: ['2'], b: ''}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: ['2']},
                    {[typeName]: 'Test', a: ['2', '3']}
                ],
                {entities: {Test: {a: {type: 'string[]'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: ['2']},
                    incremental: {a: ['2']},
                    replace: {[typeName]: 'Test', a: ['2']}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: ['3']},
                    {[typeName]: 'Test', a: ['2']}
                ],
                {entities: {Test: {a: {type: 'string[]'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: ['3']},
                    incremental: {a: ['3']},
                    replace: {[typeName]: 'Test', a: ['3']}
                }
            ],
            [
                [{[typeName]: 'Test', a: ['2']}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {type: 'string[]'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: ['2']},
                    incremental: {a: ['2']},
                    replace: {[typeName]: 'Test', a: ['2']}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: null, b: ''},
                    {[typeName]: 'Test'}
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'string[]'}, b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', b: ''}
                }
            ],
            [
                [{[typeName]: 'Test', a: [2]}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {type: 'integer[]'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: [2]},
                    incremental: {a: [2]},
                    replace: {[typeName]: 'Test', a: [2]}
                }
            ],
            [
                [{[typeName]: 'Test', a: [2.3]}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {type: 'number[]'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: [2.3]},
                    incremental: {a: [2.3]},
                    replace: {[typeName]: 'Test', a: [2.3]}
                }
            ],
            [
                [{[typeName]: 'Test', a: [true]}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {type: 'boolean[]'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: [true]},
                    incremental: {a: [true]},
                    replace: {[typeName]: 'Test', a: [true]}
                }
            ],
            [
                [{[typeName]: 'Test', a: [1]}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {type: 'DateTime[]'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: [1]},
                    incremental: {a: [1]},
                    replace: {[typeName]: 'Test', a: [1]}
                }
            ],
            [
                [{[typeName]: 'Test', a: []}, {[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            a: {
                                emptyEqualsNull: false, type: 'DateTime[]'
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: []},
                    incremental: {a: []},
                    replace: {[typeName]: 'Test', a: []}
                }
            ],
            [
                [{[typeName]: 'Test', a: [2]}, {[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            a: {
                                type: 'DateTime[]', mutable: false
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: [2]},
                    incremental: {a: [2]},
                    replace: {[typeName]: 'Test', a: [2]}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: [2, 1.1]},
                    {[typeName]: 'Test', a: [2]}
                ],
                {entities: {Test: {a: {type: 'number[]'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: [2, 1.1]},
                    incremental: {a: [2, 1.1]},
                    replace: {[typeName]: 'Test', a: [2, 1.1]}
                }
            ],
            [
                [{[typeName]: 'Test', a: [2, 1]}],
                {
                    entities: {
                        Test: {
                            a: {
                                type: 'integer[]',
                                maximumNumber: 2,
                                minimumNumber: 1
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: [2, 1]},
                    incremental: {[typeName]: 'Test', a: [2, 1]},
                    replace: {[typeName]: 'Test', a: [2, 1]}
                }
            ],
            [
                [{[typeName]: 'Test', a: [2, 1]}],
                {
                    entities: {
                        Test: {
                            a: {
                                maximumNumber: Infinity,
                                minimumNumber: 0,
                                type: 'integer[]'
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: [2, 1]},
                    incremental: {[typeName]: 'Test', a: [2, 1]},
                    replace: {[typeName]: 'Test', a: [2, 1]}
                }
            ],
            [
                [{[typeName]: 'Test', a: [2]}],
                {
                    entities: {
                        Test: {
                            a: {
                                type: 'integer[]', maximum: 2, maximumNumber: 1
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: [2]},
                    incremental: {[typeName]: 'Test', a: [2]},
                    replace: {[typeName]: 'Test', a: [2]}
                }
            ],
            [
                [{[typeName]: 'Test', a: []}],
                {
                    entities: {
                        Test: {
                            a: {
                                type: 'integer[]', maximum: 2, maximumNumber: 0
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test'},
                    incremental: {[typeName]: 'Test'},
                    replace: {[typeName]: 'Test'}
                }
            ],
            [
                [{[typeName]: 'Test', a: [2, '2']}],
                {entities: {Test: {a: {type: 'any[]'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: [2, '2']},
                    incremental: {[typeName]: 'Test', a: [2, '2']},
                    replace: {[typeName]: 'Test', a: [2, '2']}
                }
            ],
            [
                [{[typeName]: 'Test', a: [2, '2']}],
                {entities: {Test: {a: {type: [['number', 'string']]}}}},
                {
                    fillUp: {[typeName]: 'Test', a: [2, '2']},
                    incremental: {[typeName]: 'Test', a: [2, '2']},
                    replace: {[typeName]: 'Test', a: [2, '2']}
                }
            ],
            [
                [{[typeName]: 'Test', a: [{b: 'b'}]}],
                {entities: {Test: {a: {type: 'Test[]'}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', a: [{b: 'b'}]},
                    incremental: {[typeName]: 'Test', a: [{b: 'b'}]},
                    replace: {[typeName]: 'Test', a: [{b: 'b'}]}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: [{b: 'new'}]},
                    {[typeName]: 'Test', a: [{b: 'old'}]}
                ],
                {
                    entities: {
                        Data: {b: {}},
                        Test: {a: {type: 'Data[]'}}
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: [{b: 'new'}]},
                    incremental: {a: [{b: 'new'}]},
                    replace: {[typeName]: 'Test', a: [{b: 'new'}]}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: [{b: ''}]},
                    {[typeName]: 'Test', a: [{b: 'old'}]}
                ],
                {entities: {
                    Data: {b: {}},
                    Test: {a: {type: 'Data[]'}}
                }},
                {
                    fillUp: {[typeName]: 'Test', a: []},
                    incremental: {a: []},
                    replace: {[typeName]: 'Test', a: []}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: {b: [{c: ''}]}},
                    {[typeName]: 'Test', a: {b: [{c: 'old'}]}}
                ],
                {entities: {
                    Item: {c: {}},
                    Data: {b: {type: 'Item[]'}},
                    Test: {a: {type: 'Data'}}
                }},
                {
                    fillUp: {[typeName]: 'Test', a: {b: []}},
                    incremental: {a: {b: []}},
                    replace: {[typeName]: 'Test', a: {b: []}}
                }
            ],
            /*
                Array items resulting in no value are removed without
                skipping, shifting or duplicating the following items.
            */
            [
                [{[typeName]: 'Test', a: [{}, {c: 'y'}, {c: 'z'}]}],
                {entities: {Item: {c: {}}, Test: {a: {type: 'Item[]'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: [{c: 'y'}, {c: 'z'}]},
                    incremental: {[typeName]: 'Test', a: [{c: 'y'}, {c: 'z'}]},
                    replace: {[typeName]: 'Test', a: [{c: 'y'}, {c: 'z'}]}
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    a: [{c: 'x'}, {}, {}, {c: 'y'}, {}]
                }],
                {entities: {Item: {c: {}}, Test: {a: {type: 'Item[]'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: [{c: 'x'}, {c: 'y'}]},
                    incremental: {[typeName]: 'Test', a: [{c: 'x'}, {c: 'y'}]},
                    replace: {[typeName]: 'Test', a: [{c: 'x'}, {c: 'y'}]}
                }
            ],
            // Delete array
            [
                [{[typeName]: 'Test', a: null}],
                {entities: {Test: {a: {type: 'Test[]'}}}},
                {
                    fillUp: {[typeName]: 'Test'},
                    incremental: {[typeName]: 'Test'},
                    replace: {[typeName]: 'Test'}
                }
            ],
            [
                [{[typeName]: 'Test', a: undefined}],
                {entities: {Test: {a: {type: 'string[]', default: ['a']}}}},
                {
                    fillUp: {[typeName]: 'Test', a: ['a']},
                    incremental: {[typeName]: 'Test', a: ['a']},
                    replace: {[typeName]: 'Test', a: ['a']}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: null, b: 2},
                    {[typeName]: 'Test', a: []}
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'string[]', default: ['a']},
                            b: {type: 'number'}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', b: 2},
                    incremental: {a: null, b: 2},
                    replace: {[typeName]: 'Test', b: 2}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: null, b: 2},
                    {[typeName]: 'Test'}
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'string[]', default: ['a']},
                            b: {type: 'number'}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', b: 2},
                    incremental: {b: 2},
                    replace: {[typeName]: 'Test', b: 2}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: null, b: 2},
                    {[typeName]: 'Test', a: []}
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'string[]', default: ['a']},
                            b: {type: 'number'}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', b: 2},
                    incremental: {a: null, b: 2},
                    replace: {[typeName]: 'Test', b: 2}
                }
            ],
            [
                [{[typeName]: 'Test', b: 2}, {[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            a: {type: 'string[]', default: ['a']},
                            b: {type: 'number'}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', b: 2},
                    incremental: {b: 2},
                    replace: {[typeName]: 'Test', b: 2}
                }
            ],
            // endregion
            // region nested property
            /// region property type
            [
                [
                    {[typeName]: 'Test', b: 'b'},
                    {[typeName]: 'Test', a: {[typeName]: 'Test'}}
                ],
                {entities: {Test: {a: {type: 'Test'}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', b: 'b'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: null, b: 'b'},
                    {[typeName]: 'Test'}
                ],
                {entities: {Test: {a: {type: 'Test'}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', b: 'b'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: {b: null}, b: 'b'},
                    {[typeName]: 'Test'}
                ],
                {entities: {Test: {a: {type: 'Test'}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', b: 'b'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: {b: '2'}, b: 'b'},
                    {[typeName]: 'Test', a: {b: '2'}}
                ],
                {entities: {Test: {a: {type: 'Test'}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', a: {b: '2'}, b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', a: {b: '2'}, b: 'b'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: {b: 'a'}, b: '3'},
                    {[typeName]: 'Test', a: {b: 'a'}, b: '2'}
                ],
                {entities: {Test: {a: {type: 'Test'}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', a: {b: 'a'}, b: '3'},
                    incremental: {b: '3'},
                    replace: {[typeName]: 'Test', a: {b: 'a'}, b: '3'}
                }
            ],
            [
                [{[typeName]: 'Test', a: {b: 2}}],
                {entities: {Test: {a: {type: 'Test'}, b: {type: 'any'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: {b: 2}},
                    incremental: {[typeName]: 'Test', a: {b: 2}},
                    replace: {[typeName]: 'Test', a: {b: 2}}
                }
            ],
            [
                [{[typeName]: 'Test', a: {b: 'b'}}],
                {entities: {Test: {a: {type: 'Test'}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', a: {b: 'b'}},
                    incremental: {[typeName]: 'Test', a: {b: 'b'}},
                    replace: {[typeName]: 'Test', a: {b: 'b'}}
                }
            ],
            /// endregion
            /// region property existence
            [
                [
                    {[typeName]: 'Test', a: {[typeName]: 'Test'}, b: 'b'},
                    {[typeName]: 'Test'}
                ],
                {entities: {Test: {a: {type: 'Test'}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', b: 'b'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: {b: null}, b: 'b'},
                    {[typeName]: 'Test', b: 'a'}
                ],
                {entities: {Test: {a: {type: 'Test'}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', b: 'b'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: {b: '2'}, b: 'b'},
                    {[typeName]: 'Test', a: {b: '2'}, b: 'a'}
                ],
                {
                    entities: {Test: {a: {type: 'Test'}, b: {nullable: false}}}
                },
                {
                    fillUp: {[typeName]: 'Test', a: {b: '2'}, b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', a: {b: '2'}, b: 'b'}
                }
            ],
            /// endregion
            /// region property readonly
            [
                [
                    {[typeName]: 'Test', a: {b: 'b'}, c: 'c'},
                    {[typeName]: 'Test', a: {b: 'b'}}
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'Test'},
                            b: {writable: false},
                            c: {}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: {b: 'b'}, c: 'c'},
                    incremental: {c: 'c'},
                    replace: {[typeName]: 'Test', a: {b: 'b'}, c: 'c'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: {b: 'a'}, b: 'b'},
                    {[typeName]: 'Test', a: {b: 'a'}}
                ],
                {
                    entities: {
                        Test: {a: {type: 'Test', writable: false}, b: {}}
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: {b: 'a'}, b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', a: {b: 'a'}, b: 'b'}
                }
            ],
            /// endregion
            /// region property range
            [
                [
                    {[typeName]: 'Test', a: 4, b: {a: 3}},
                    {[typeName]: 'Test'}
                ],
                {
                    entities: {
                        Test: {
                            a: {type: 'integer', minimum: 3},
                            b: {type: 'Test'}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 4, b: {a: 3}},
                    incremental: {a: 4, b: {a: 3}},
                    replace: {[typeName]: 'Test', a: 4, b: {a: 3}}
                }
            ],
            [
                [{[typeName]: 'Test', a: '1', b: {a: '1'}}],
                {
                    entities: {
                        Test: {a: {maximumLength: 1}, b: {type: 'Test'}}
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: '1', b: {a: '1'}},
                    incremental: {[typeName]: 'Test', a: '1', b: {a: '1'}},
                    replace: {[typeName]: 'Test', a: '1', b: {a: '1'}}
                }
            ],
            /// endregion
            /// region property pattern
            [
                [{[typeName]: 'Test', b: {a: 'a'}}],
                {entities: {Test: {a: {pattern: 'a'}, b: {type: 'Test'}}}},
                {
                    fillUp: {[typeName]: 'Test', b: {a: 'a'}},
                    incremental: {[typeName]: 'Test', b: {a: 'a'}},
                    replace: {[typeName]: 'Test', b: {a: 'a'}}
                }
            ],
            [
                [{[typeName]: 'Test', b: {a: 'a'}}],
                {
                    entities: {
                        Test: {a: {pattern: ['b', 'a']}, b: {type: 'Test'}}
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', b: {a: 'a'}},
                    incremental: {[typeName]: 'Test', b: {a: 'a'}},
                    replace: {[typeName]: 'Test', b: {a: 'a'}}
                }
            ],
            [
                [{[typeName]: 'Test', b: {a: 'a'}}],
                {
                    entities: {
                        Test: {a: {invertedPattern: 'b'}, b: {type: 'Test'}}
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', b: {a: 'a'}},
                    incremental: {[typeName]: 'Test', b: {a: 'a'}},
                    replace: {[typeName]: 'Test', b: {a: 'a'}}
                }
            ],
            [
                [{[typeName]: 'Test', b: {a: 'a'}}],
                {
                    entities: {
                        Test: {
                            a: {invertedPattern: ['b', 'c']}, b: {type: 'Test'}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', b: {a: 'a'}},
                    incremental: {[typeName]: 'Test', b: {a: 'a'}},
                    replace: {[typeName]: 'Test', b: {a: 'a'}}
                }
            ],
            /// endregion
            /// region property constraint
            [
                [{[typeName]: 'Test', a: 'b', b: {a: 'b'}}],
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
                {
                    fillUp: {[typeName]: 'Test', a: 'b', b: {a: 'b'}},
                    incremental: {[typeName]: 'Test', a: 'b', b: {a: 'b'}},
                    replace: {[typeName]: 'Test', a: 'b', b: {a: 'b'}}
                }
            ],
            /// endregion
            // endregion
            [
                [{[typeName]: 'Test1', a: '2'}],
                {
                    entities: {
                        Test1: {a: {type: 'foreignKey:Test2'}},
                        Test2: {[idName]: {type: 'string'}}
                    }
                },
                {
                    fillUp: {[typeName]: 'Test1', a: '2'},
                    incremental: {[typeName]: 'Test1', a: '2'},
                    replace: {[typeName]: 'Test1', a: '2'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 2}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {type: 2}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 2},
                    incremental: {a: 2},
                    replace: {[typeName]: 'Test', a: 2}
                }
            ],
            [
                [{[typeName]: 'Test', a: 2}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {type: [2, 'boolean']}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 2},
                    incremental: {a: 2},
                    replace: {[typeName]: 'Test', a: 2}
                }
            ],
            [
                [{[typeName]: 'Test', a: false}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {type: [2, 'boolean']}}}},
                {
                    fillUp: {[typeName]: 'Test', a: false},
                    incremental: {a: false},
                    replace: {[typeName]: 'Test', a: false}
                }
            ]
        ]))(
            '%#. allowed property type validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        /// region property range
        test.each(adaptTests([
            [
                [{[typeName]: 'Test'}],
                {entities: {Test: {a: {type: 'number', default: 2}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 2},
                    incremental: {[typeName]: 'Test', a: 2},
                    replace: {[typeName]: 'Test', a: 2}
                }
            ],
            [
                [{[typeName]: 'Test', a: 3}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {type: 'number', minimum: 3}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 3},
                    incremental: {a: 3},
                    replace: {[typeName]: 'Test', a: 3}
                }
            ],
            [
                [{[typeName]: 'Test', a: 1}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {type: 'number', maximum: 1}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 1},
                    incremental: {a: 1},
                    replace: {[typeName]: 'Test', a: 1}
                }
            ],
            [
                [{[typeName]: 'Test', a: '123'}, {[typeName]: 'Test'}],
                {entities: {Test: {a: {minimumLength: 3}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '123'},
                    incremental: {a: '123'},
                    replace: {[typeName]: 'Test', a: '123'}
                }
            ],
            [
                [{[typeName]: 'Test', a: '1'}],
                {entities: {Test: {a: {maximumLength: 1}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '1'},
                    incremental: {[typeName]: 'Test', a: '1'},
                    replace: {[typeName]: 'Test', a: '1'}
                }
            ]
        ]))(
            '%#. allowed property range validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        /// region selection
        test.each(adaptTests([
            [
                [{[typeName]: 'Test', a: 2}],
                {entities: {Test: {a: {selection: [2], type: 'number'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 2},
                    incremental: {[typeName]: 'Test', a: 2},
                    replace: {[typeName]: 'Test', a: 2}
                }
            ],
            [
                [{[typeName]: 'Test', a: 2}],
                {entities: {Test: {a: {selection: [1, 2], type: 'number'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 2},
                    incremental: {[typeName]: 'Test', a: 2},
                    replace: {[typeName]: 'Test', a: 2}
                }
            ],
            [
                [{[typeName]: 'Test', a: '2'}],
                {
                    entities: {
                        Test: {
                            a: {
                                selection: {'1': 'a', '2': 'b'}, type: 'string'
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: '2'},
                    incremental: {[typeName]: 'Test', a: '2'},
                    replace: {[typeName]: 'Test', a: '2'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 2}],
                {
                    entities: {
                        Test: {
                            a: {
                                selection: [
                                    {label: 'a', value: 1}, {
                                        label: 'b',
                                        value: 2
                                    }
                                ],
                                type: 'number'
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 2},
                    incremental: {[typeName]: 'Test', a: 2},
                    replace: {[typeName]: 'Test', a: 2}
                }
            ],
            // Date time selections are normalized before comparison.
            [
                [{[typeName]: 'Test', a: 10}],
                {entities: {Test: {a: {
                    selection: ['1970-01-01T00:00:10.000Z', 20],
                    type: 'DateTime'
                }}}},
                {
                    fillUp: {[typeName]: 'Test', a: 10},
                    incremental: {[typeName]: 'Test', a: 10},
                    replace: {[typeName]: 'Test', a: 10}
                }
            ]
        ]))(
            '%#. allowed selection validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        /// region property pattern
        test.each(adaptTests([
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {Test: {a: {pattern: 'a'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 'a'},
                    incremental: {[typeName]: 'Test', a: 'a'},
                    replace: {[typeName]: 'Test', a: 'a'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {Test: {a: {pattern: ['b', 'a']}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 'a'},
                    incremental: {[typeName]: 'Test', a: 'a'},
                    replace: {[typeName]: 'Test', a: 'a'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {Test: {a: {invertedPattern: 'b'}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 'a'},
                    incremental: {[typeName]: 'Test', a: 'a'},
                    replace: {[typeName]: 'Test', a: 'a'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {Test: {a: {invertedPattern: ['b', 'c']}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 'a'},
                    incremental: {[typeName]: 'Test', a: 'a'},
                    replace: {[typeName]: 'Test', a: 'a'}
                }
            ]
        ]))(
            '%#. allowed property pattern validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        /// region property constraint
        test.each(adaptTests([
            [
                [{[typeName]: 'Test', a: 'b'}],
                {
                    entities: {
                        Test: {a: {constraintExpression: {evaluation: 'true'}}}
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 'b'},
                    incremental: {[typeName]: 'Test', a: 'b'},
                    replace: {[typeName]: 'Test', a: 'b'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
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
                {
                    fillUp: {[typeName]: 'Test', a: 'a'},
                    incremental: {[typeName]: 'Test', a: 'a'},
                    replace: {[typeName]: 'Test', a: 'a'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
                {
                    entities: {
                        Test: {
                            a: {
                                constraintExecution: {
                                    evaluation: 'return newValue === "a"'
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 'a'},
                    incremental: {[typeName]: 'Test', a: 'a'},
                    replace: {[typeName]: 'Test', a: 'a'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
                {
                    entities: {
                        Test: {
                            a: {
                                constraintExecution: {
                                    evaluation: 'return newValue === "a"'
                                },
                                description:
                                    '`Value have to be "a" not "${newValue}".`'
                            }
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 'a'},
                    incremental: {[typeName]: 'Test', a: 'a'},
                    replace: {[typeName]: 'Test', a: 'a'}
                }
            ]
        ]))(
            '%#. allowed property constraint validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        // endregion
    }
})
