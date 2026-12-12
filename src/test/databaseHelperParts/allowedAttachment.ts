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
import type {Attachment} from '../../type'

import {describe, test} from '@jest/globals'

import {
    UPDATE_STRATEGIES,
    attachmentName,
    createValidationTesters,
    typeName
} from './environment'
// endregion
describe('databaseHelper', () => {
    for (const updateStrategy of UPDATE_STRATEGIES) {
        const {adaptTests, allowedTester} =
            createValidationTesters(updateStrategy)

        // region allowed writes
        /// region attachment
        test.each(adaptTests([
            [
                [{[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    minimumNumber: 1
                                }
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
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        test: {
                            /* eslint-disable camelcase */
                            content_type: 'text/plain',
                            /* eslint-enable camelcase */
                            data: ''
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                test: {
                                    maximumNumber: 1
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test', [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        }
                    },
                    incremental: {
                        [typeName]: 'Test', [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        }
                    },
                    replace: {
                        [typeName]: 'Test', [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        }
                    }
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        'favicon.png': {
                            /* eslint-disable camelcase */
                            content_type: 'image/png',
                            /* eslint-enable camelcase */
                            data: 'abc'
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    contentTypePattern:
                                        'image/(?:p?jpe?g|png|svg)',
                                    fileName:
                                        {pattern: '.+\\.(?:jpe?g|png|svg)'},
                                    maximumNumber: 1,
                                    nullable: false
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test', [attachmentName]: {
                            'favicon.png': {
                                /* eslint-disable camelcase */
                                content_type: 'image/png',
                                /* eslint-enable camelcase */
                                data: 'abc'
                            }
                        }
                    },
                    incremental: {
                        [typeName]: 'Test', [attachmentName]: {
                            'favicon.png': {
                                /* eslint-disable camelcase */
                                content_type: 'image/png',
                                /* eslint-enable camelcase */
                                data: 'abc'
                            }
                        }
                    },
                    replace: {
                        [typeName]: 'Test', [attachmentName]: {
                            'favicon.png': {
                                /* eslint-disable camelcase */
                                content_type: 'image/png',
                                /* eslint-enable camelcase */
                                data: 'abc'
                            }
                        }
                    }
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        'favicon.png': {
                            /* eslint-disable camelcase */
                            content_type: 'image/png',
                            /* eslint-enable camelcase */
                            data: 'abc'
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    contentTypePattern: [
                                        'image/(?:p?jpe?g)', 'image/(?:png|svg)'
                                    ],
                                    fileName: {
                                        pattern: [
                                            '.+\\.(?:jpe?g|svg)',
                                            '.+\\.(?:jpe?g|png)'
                                        ]
                                    },
                                    maximumNumber: 1,
                                    nullable: false
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test', [attachmentName]: {
                            'favicon.png': {
                                /* eslint-disable camelcase */
                                content_type: 'image/png',
                                /* eslint-enable camelcase */
                                data: 'abc'
                            }
                        }
                    },
                    incremental: {
                        [typeName]: 'Test', [attachmentName]: {
                            'favicon.png': {
                                /* eslint-disable camelcase */
                                content_type: 'image/png',
                                /* eslint-enable camelcase */
                                data: 'abc'
                            }
                        }
                    },
                    replace: {
                        [typeName]: 'Test', [attachmentName]: {
                            'favicon.png': {
                                /* eslint-disable camelcase */
                                content_type: 'image/png',
                                /* eslint-enable camelcase */
                                data: 'abc'
                            }
                        }
                    }
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        test: {
                            /* eslint-disable camelcase */
                            content_type: 'text/plain',
                            /* eslint-enable camelcase */
                            data: ''
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                test: {
                                    nullable: false
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test', [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        }
                    },
                    incremental: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        }
                    },
                    replace: {
                        [typeName]: 'Test', [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        }
                    }
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        /* eslint-disable camelcase */
                        a: {content_type: 'text/plain', data: ''},
                        b: {content_type: 'text/plain', data: ''}
                        /* eslint-enable camelcase */
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    fileName: {pattern: /[ab]/},
                                    maximumNumber: 2,
                                    minimumNumber: 2
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test', [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    incremental: {
                        [typeName]: 'Test', [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    replace: {
                        [typeName]: 'Test', [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    }
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        /* eslint-disable camelcase */
                        a: {content_type: 'text/plain', data: ''},
                        b: {content_type: 'text/plain', data: ''}
                        /* eslint-enable camelcase */
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    fileName: {pattern: [/[cd]/, /[ab]/]},
                                    maximumNumber: 2,
                                    minimumNumber: 2
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test', [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    incremental: {
                        [typeName]: 'Test', [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    replace: {
                        [typeName]: 'Test', [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    }
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        /* eslint-disable camelcase */
                        a: {content_type: 'text/plain', data: ''},
                        b: {content_type: 'text/plain', data: ''}
                        /* eslint-enable camelcase */
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    fileName: {pattern: 'a|b'},
                                    maximumNumber: 2
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test', [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    incremental: {
                        [typeName]: 'Test', [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    replace: {
                        [typeName]: 'Test', [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    }
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        /* eslint-disable camelcase */
                        a: {content_type: 'text/plain', data: ''},
                        b: {content_type: 'text/plain', data: ''}
                        /* eslint-enable camelcase */
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    fileName: {
                                        invertedPattern: ['c|d'],
                                        pattern: /.*/
                                    },
                                    maximumNumber: 2
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    incremental: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: ''},
                            b: {content_type: 'text/plain', data: ''}
                            /* eslint-enable camelcase */
                        }
                    }
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        /* eslint-disable camelcase */
                        a: {content_type: 'image/png', data: ''},
                        b: {content_type: 'image/jpeg', data: ''}
                        /* eslint-enable camelcase */
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    contentTypePattern: /image\/.+/,
                                    fileName: {pattern: 'a|b'}
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'image/png', data: ''},
                            b: {content_type: 'image/jpeg', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    incremental: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'image/png', data: ''},
                            b: {content_type: 'image/jpeg', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'image/png', data: ''},
                            b: {content_type: 'image/jpeg', data: ''}
                            /* eslint-enable camelcase */
                        }
                    }
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'image/png', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            b: {content_type: 'image/jpeg', data: ''}
                            /* eslint-enable camelcase */
                        }
                    }
                ],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    fileName: {pattern: '.*'}
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test', [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'image/png', data: ''},
                            b: {content_type: 'image/jpeg', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    incremental: {
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'image/png', data: ''}
                            /* eslint-enable camelcase */
                        }
                    },
                    replace: {
                        [typeName]: 'Test', [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'image/png', data: ''}
                            /* eslint-enable camelcase */
                        }
                    }
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {data: null} as unknown as Attachment
                        },
                        b: 'b'
                    },
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {
                                /* eslint-disable camelcase */
                                content_type: 'image/jpeg',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        }
                    }
                ],
                {entities: {Test: {[attachmentName]: {a: {}}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', b: 'b'}
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {data: null} as unknown as Attachment
                        },
                        b: 'b'
                    },
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {
                                /* eslint-disable camelcase */
                                content_type: 'image/jpeg',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        }
                    }
                ],
                {entities: {Test: {[attachmentName]: {a: {}}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', b: 'b'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: 'a'},
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {
                                /* eslint-disable camelcase */
                                content_type: 'image/jpeg',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        }
                    }
                ],
                {entities: {Test: {[attachmentName]: {a: {}}, a: {}}}},
                {
                    fillUp: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {
                                /* eslint-disable camelcase */
                                content_type: 'image/jpeg',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        },
                        a: 'a'
                    },
                    incremental: {a: 'a'},
                    replace: {[typeName]: 'Test', a: 'a'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: 'a'},
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {
                                /* eslint-disable camelcase */
                                content_type: 'image/jpeg',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        }
                    }
                ],
                {entities: {Test: {[attachmentName]: {a: {}}, a: {}}}},
                {
                    fillUp: {
                        [typeName]: 'Test', [attachmentName]: {
                            a: {
                                /* eslint-disable camelcase */
                                content_type: 'image/jpeg',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        },
                        a: 'a'
                    },
                    incremental: {a: 'a'},
                    replace: {[typeName]: 'Test', a: 'a'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: 'a'},
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {
                                /* eslint-disable camelcase */
                                content_type: 'image/jpeg',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        }
                    }
                ],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                a: {
                                    minimumNumber: 0, nullable: false
                                }
                            },
                            a: {}
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {
                                /* eslint-disable camelcase */
                                content_type: 'image/jpeg',
                                /* eslint-enable camelcase */
                                data: ''
                            }
                        },
                        a: 'a'
                    },
                    incremental: {a: 'a'},
                    replace: {[typeName]: 'Test', a: 'a'}
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        a: {data: 'a', length: 1} as unknown as Attachment
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                a: {
                                    minimumSize: 1
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {data: 'a', length: 1} as unknown as Attachment
                        }
                    },
                    incremental: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {data: 'a', length: 1} as unknown as Attachment
                        }
                    },
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {data: 'a', length: 1} as unknown as Attachment
                        }
                    }
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        a: {data: 'abc', length: 3} as unknown as Attachment
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                a: {
                                    maximumSize: 3, minimumSize: 2
                                }
                            }
                        }
                    }
                },
                {
                    fillUp: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {data: 'abc', length: 3} as
                                unknown as
                                Attachment
                        }
                    },
                    incremental: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {data: 'abc', length: 3} as
                                unknown as
                                Attachment
                        }
                    },
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: {data: 'abc', length: 3} as
                                unknown as
                                Attachment
                        }
                    }
                }
            ],
            // Legacy "contentType" properties are migrated.
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {test: {
                        contentType: 'text/plain', data: ''
                    } as unknown as Attachment}
                }],
                {entities: {Test: {[attachmentName]: {test: {}}}}},
                {
                    fillUp: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            // eslint-disable-next-line camelcase
                            test: {content_type: 'text/plain', data: ''}
                        }
                    },
                    incremental: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            // eslint-disable-next-line camelcase
                            test: {content_type: 'text/plain', data: ''}
                        }
                    },
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            // eslint-disable-next-line camelcase
                            test: {content_type: 'text/plain', data: ''}
                        }
                    }
                }
            ],
            /*
                Attachments given as "null" or without data are removed, also
                if they follow each other.
            */
            [
                [
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            a: null as unknown as Attachment,
                            b: {data: null} as unknown as Attachment
                        },
                        c: 'new'
                    },
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: 'YQ=='},
                            b: {content_type: 'text/plain', data: 'Yg=='}
                            /* eslint-enable camelcase */
                        },
                        c: 'old'
                    }
                ],
                {entities: {Test: {
                    [attachmentName]: {
                        a: {nullable: true}, b: {nullable: true}
                    },
                    c: {}
                }}},
                {
                    fillUp: {[typeName]: 'Test', c: 'new'},
                    incremental: {c: 'new'},
                    replace: {[typeName]: 'Test', c: 'new'}
                }
            ],
            // Attachments with the same name are seen as one.
            [
                [
                    {[typeName]: 'Test', [attachmentName]: {
                        // eslint-disable-next-line camelcase
                        'a.txt': {content_type: 'text/plain', data: 'Yg=='}
                    }},
                    {[typeName]: 'Test', [attachmentName]: {
                        // eslint-disable-next-line camelcase
                        'a.txt': {content_type: 'text/plain', data: 'YQ=='}
                    }}
                ],
                {entities: {Test: {[attachmentName]: {files: {
                    fileName: {pattern: '.+'},
                    maximumNumber: 1,
                    updateStrategy: 'incremental'
                }}}}},
                {
                    fillUp: {[typeName]: 'Test', [attachmentName]: {
                        // eslint-disable-next-line camelcase
                        'a.txt': {content_type: 'text/plain', data: 'Yg=='}
                    }},
                    incremental: {[attachmentName]: {
                        // eslint-disable-next-line camelcase
                        'a.txt': {content_type: 'text/plain', data: 'Yg=='}
                    }},
                    replace: {[typeName]: 'Test', [attachmentName]: {
                        // eslint-disable-next-line camelcase
                        'a.txt': {content_type: 'text/plain', data: 'Yg=='}
                    }}
                }
            ],
            // Removed attachments of previous versions are not counted.
            [
                [
                    {[typeName]: 'Test', [attachmentName]: {
                        'a.txt': null,
                        // eslint-disable-next-line camelcase
                        'b.txt': {content_type: 'text/plain', data: 'Yg=='}
                    }},
                    {[typeName]: 'Test', [attachmentName]: {
                        // eslint-disable-next-line camelcase
                        'a.txt': {content_type: 'text/plain', data: 'YQ=='}
                    }}
                ],
                {entities: {Test: {[attachmentName]: {files: {
                    fileName: {pattern: '.+'},
                    maximumNumber: 1,
                    updateStrategy: 'incremental'
                }}}}},
                {
                    fillUp: {[typeName]: 'Test', [attachmentName]: {
                        // eslint-disable-next-line camelcase
                        'b.txt': {content_type: 'text/plain', data: 'Yg=='}
                    }},
                    incremental: {[attachmentName]: {
                        // eslint-disable-next-line camelcase
                        'b.txt': {content_type: 'text/plain', data: 'Yg=='}
                    }},
                    replace: {[typeName]: 'Test', [attachmentName]: {
                        // eslint-disable-next-line camelcase
                        'b.txt': {content_type: 'text/plain', data: 'Yg=='}
                    }}
                }
            ],
            // Unchanged attachments satisfy access constraints.
            [
                [
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: 'YQ=='},
                            b: {content_type: 'text/plain', data: 'Yg=='}
                            /* eslint-enable camelcase */
                        },
                        c: 'new'
                    },
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: 'YQ=='},
                            b: {content_type: 'text/plain', data: 'Yg=='}
                            /* eslint-enable camelcase */
                        },
                        c: 'old'
                    }
                ],
                {entities: {Test: {
                    [attachmentName]: {
                        a: {mutable: false}, b: {writable: false}
                    },
                    c: {}
                }}},
                {
                    fillUp: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: 'YQ=='},
                            b: {content_type: 'text/plain', data: 'Yg=='}
                            /* eslint-enable camelcase */
                        },
                        c: 'new'
                    },
                    incremental: {c: 'new'},
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            /* eslint-disable camelcase */
                            a: {content_type: 'text/plain', data: 'YQ=='},
                            b: {content_type: 'text/plain', data: 'Yg=='}
                            /* eslint-enable camelcase */
                        },
                        c: 'new'
                    }
                }
            ]
        ]))(
            '%#. allowed attachment validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        // endregion
    }
})
