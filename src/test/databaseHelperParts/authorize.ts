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
import {
    TEST_THROW_SYMBOL,
    testEachAgainstSameExpectation
} from 'clientnode/test-helper'

import {describe} from '@jest/globals'

import {authorize} from '../../databaseHelper'

import {attachmentName, baseDocument, typeName} from './environment'
// endregion
describe('databaseHelper', () => {
    testEachAgainstSameExpectation<typeof authorize>(
        'authorize',
        authorize,
        TEST_THROW_SYMBOL,

        [
            {...baseDocument, [typeName]: 'Test'},
            null,
            {roles: []},
            {},
            {Test: {properties: {}, read: ['users'], write: []}}
        ],
        // Attachment roles apply to files matching their file name pattern.
        [
            {[attachmentName]: {'logo.png': {}}},
            {[typeName]: 'Test'},
            {roles: ['users']},
            {},
            {Test: {
                attachments: {logo: {
                    fileNamePatterns: ['^logo\\.png$'],
                    read: ['reader'],
                    write: []
                }},
                properties: {},
                read: ['users'],
                write: []
            }},
            true
        ],
        // Model roles apply to files not matching any attachment type.
        [
            {[attachmentName]: {'other.png': {}}},
            {[typeName]: 'Test'},
            {roles: ['reader']},
            {},
            {Test: {
                attachments: {logo: {
                    fileNamePatterns: ['^logo\\.png$'],
                    read: ['reader'],
                    write: []
                }},
                properties: {},
                read: ['users'],
                write: []
            }},
            true
        ],
        [
            {...baseDocument, [typeName]: 'Test'},
            null,
            {roles: ['users']},
            {},
            {}
        ],
        [
            {...baseDocument, [typeName]: 'Test', a: 'a'},
            null,
            {roles: ['users']},
            {},
            {Test: {
                properties: {a: {read: [], write: []}},
                read: [],
                write: ['users']
            }}
        ],
        [
            {
                ...baseDocument,
                [typeName]: 'Test',
                subTest: {
                    [typeName]: 'SubTest',
                    a: 2
                }
            },
            null,
            {roles: ['users']},
            {},
            {
                Test: {
                    properties: {},
                    read: [],
                    write: ['users']
                },
                SubTest: {
                    properties: {a: {read: ['users'], write: []}},
                    read: [],
                    write: ['users']
                }
            }
        ],
        /*
            Nested documents are authorized against their specified model type
            even if the client omits the type.
        */
        [
            {...baseDocument, [typeName]: 'Test', subTest: {a: 2}},
            null,
            {roles: ['users']},
            {},
            {
                Test: {
                    properties: {},
                    propertyTypes: {subTest: ['SubTest']},
                    read: [],
                    write: ['users']
                },
                SubTest: {
                    properties: {a: {read: ['users'], write: []}},
                    read: [],
                    write: ['users']
                }
            }
        ],
        // A client given type not matching the specified one is ignored.
        [
            {
                ...baseDocument,
                [typeName]: 'Test',
                subTest: {[typeName]: 'Loose', a: 2}
            },
            null,
            {roles: ['users']},
            {},
            {
                Loose: {properties: {}, read: [], write: ['users']},
                Test: {
                    properties: {},
                    propertyTypes: {subTest: ['SubTest']},
                    read: [],
                    write: ['users']
                },
                SubTest: {
                    properties: {a: {read: ['users'], write: []}},
                    read: [],
                    write: ['users']
                }
            }
        ],
        // Nested documents in arrays are authorized as well.
        [
            {...baseDocument, [typeName]: 'Test', subTests: [{a: 2}]},
            null,
            {roles: ['users']},
            {},
            {
                Test: {
                    properties: {},
                    propertyTypes: {subTests: ['SubTest']},
                    read: [],
                    write: ['users']
                },
                SubTest: {
                    properties: {a: {read: ['users'], write: []}},
                    read: [],
                    write: ['users']
                }
            }
        ],
        // Models without own roles do not stop authorizing nested models.
        [
            {...baseDocument, [typeName]: 'Test', sub: {deep: {a: 2}}},
            null,
            {roles: ['users']},
            {},
            {
                Deep: {
                    properties: {a: {read: [], write: []}},
                    read: [],
                    write: ['users']
                },
                Middle: {
                    inheritRoles: true,
                    properties: {},
                    propertyTypes: {deep: ['Deep']},
                    read: [],
                    write: []
                },
                Test: {
                    properties: {},
                    propertyTypes: {sub: ['Middle']},
                    read: [],
                    write: ['users']
                }
            }
        ]
    )
    testEachAgainstSameExpectation<typeof authorize>(
        'authorize',
        authorize,
        true,

        [{}],
        [{}, null, {roles: ['_admin']}],
        [
            {[attachmentName]: {'logo.png': {}}},
            {[typeName]: 'Test'},
            {roles: ['reader']},
            {},
            {Test: {
                attachments: {logo: {
                    fileNamePatterns: ['^logo\\.(?:jpe?g|png)$'],
                    read: ['reader'],
                    write: []
                }},
                properties: {},
                read: ['users'],
                write: []
            }},
            true
        ],
        [
            {[attachmentName]: {data: {}}},
            {[typeName]: 'Test'},
            {roles: ['reader']},
            {},
            {Test: {
                attachments: {file: {
                    fileName: 'data', read: ['reader'], write: []
                }},
                properties: {},
                read: ['users'],
                write: []
            }},
            true
        ],
        [
            {[attachmentName]: {file: {}}},
            {[typeName]: 'Test'},
            {roles: ['reader']},
            {},
            {Test: {
                attachments: {file: {read: ['reader'], write: []}},
                properties: {},
                read: ['users'],
                write: []
            }},
            true
        ],
        [
            {},
            null,
            {roles: ['_admin']},
            {},
            {}
        ],
        [
            {'-type': 'Test'},
            null,
            {roles: ['users']},
            {},
            {Test: {properties: {}, read: [], write: ['users']}}
        ],
        [
            {'-type': 'Test'},
            {},
            {roles: ['users']},
            {},
            {Test: {properties: {}, read: [], write: ['users']}}
        ],
        [
            {
                ...baseDocument,
                [typeName]: 'Test',
                subTest: {
                    [typeName]: 'SubTest',
                    a: 2
                }
            },
            null,
            {roles: ['users']},
            {},
            {
                Test: {
                    properties: {},
                    read: [],
                    write: ['users']
                },
                SubTest: {
                    properties: {a: {read: [], write: ['users']}},
                    read: [],
                    write: ['users']
                }
            }
        ],
        [
            {
                ...baseDocument,
                [typeName]: 'Test',
                subTest: {
                    [typeName]: 'SubTest',
                    subSubTest: {
                        [typeName]: 'SubSubTest',
                        a: 2
                    }
                }
            },
            null,
            {roles: ['users']},
            {},
            {
                Test: {
                    properties: {},
                    read: [],
                    write: ['users']
                },
                SubTest: {
                    properties: {},
                    read: [],
                    write: ['users']
                },
                SubSubTest: {
                    properties: {a: {read: [], write: ['users']}},
                    read: [],
                    write: ['users']
                }
            }
        ],
        // Nested documents without a given type use their specified type.
        [
            {...baseDocument, [typeName]: 'Test', subTests: [{a: 2}]},
            null,
            {roles: ['users']},
            {},
            {
                Test: {
                    properties: {},
                    propertyTypes: {subTests: ['SubTest']},
                    read: [],
                    write: ['users']
                },
                SubTest: {
                    properties: {a: {read: [], write: ['users']}},
                    read: [],
                    write: ['users']
                }
            }
        ],
        // Models without own roles inherit the roles of their parent.
        [
            {...baseDocument, [typeName]: 'Test', sub: {b: 2}},
            null,
            {roles: ['users']},
            {},
            {
                Middle: {
                    inheritRoles: true,
                    properties: {},
                    propertyTypes: {deep: ['Deep']},
                    read: [],
                    write: []
                },
                Test: {
                    properties: {},
                    propertyTypes: {sub: ['Middle']},
                    read: [],
                    write: ['users']
                }
            }
        ]
    )
})
