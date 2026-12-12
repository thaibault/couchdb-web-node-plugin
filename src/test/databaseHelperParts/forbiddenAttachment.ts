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
    attachmentName,
    createValidationTesters,
    typeName
} from './environment'
// endregion
describe('databaseHelper', () => {
    for (const updateStrategy of UPDATE_STRATEGIES) {
        const {forbiddenTester} =
            createValidationTesters(updateStrategy)

        // region forbidden writes
        /// region attachment
        test.each([
            // Non specified attachments aren't allowed.
            [
                [{[typeName]: 'Test', [attachmentName]: {}}],
                {entities: {Test: {}}},
                'Property'
            ],
            // Required attachments have to be present.
            [
                [{[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    fileName: {pattern: '.*'},
                                    minimumNumber: 1,
                                    nullable: false
                                }
                            }
                        }
                    }
                },
                'AttachmentMissing'
            ],
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        test: {
                            data: null
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    nullable: false
                                }
                            }
                        }
                    }
                },
                'AttachmentMissing'
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {test: {data: null}}
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                test: {
                                    minimumNumber: 1, nullable: false
                                }
                            }
                        }
                    }
                },
                'AttachmentMissing'
            ],
            // Every required attachments have to be present.
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        /* eslint-disable camelcase */
                        a: {data: '', content_type: 'text/plain'}
                        /* eslint-enable camelcase */
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                a: {minimumNumber: 1, nullable: false},
                                b: {minimumNumber: 1, nullable: false}
                            }
                        }
                    }
                },
                'AttachmentMissing'
            ],
            [
                [{[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                a: {
                                    minimumNumber: 1, nullable: false
                                }
                            }
                        }
                    }
                },
                'AttachmentMissing'
            ],
            [
                [{[typeName]: 'Test', [attachmentName]: null}],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    minimumNumber: 1, nullable: false
                                }
                            }
                        }
                    }
                },
                'AttachmentMissing'
            ],
            // Attachments have to be attachments types.
            [
                [{[typeName]: 'Test', [attachmentName]: new Date()}],
                {entities: {Test: {[attachmentName]: {data: {}}}}},
                'AttachmentType'
            ],
            // Number of attachments have to be in its specified bounds.
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        /* eslint-disable camelcase */
                        a: {data: '', content_type: 'text/plain'},
                        b: {data: '', content_type: 'text/plain'}
                        /* eslint-enable camelcase */
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    fileName: {pattern: '.*'},
                                    maximumNumber: 1
                                }
                            }
                        }
                    }
                },
                'AttachmentMaximum'
            ],
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        test: {
                            /* eslint-disable camelcase */
                            data: '', content_type: 'text/plain'
                            /* eslint-enable camelcase */
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                test: {
                                    minimumNumber: 2
                                }
                            }
                        }
                    }
                },
                'AttachmentMinimum'
            ],
            [
                [{[typeName]: 'Test', [attachmentName]: {}}],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    minimumNumber: 1, nullable: false
                                }
                            }
                        }
                    }
                },
                'AttachmentMissing'
            ],
            /*
                Needed attachments should be removable if no proper replacement
                is provided.
            */
            [
                [
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {test: {data: null}}
                    },
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain', data: ''
                                /* eslint-enable camelcase */
                            }
                        }
                    }
                ],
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
                'AttachmentMissing'
            ],
            // Attachments types should match their specification.
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        a: {
                            /* eslint-disable camelcase */
                            data: '', content_type: 'text/plain'
                            /* eslint-enable camelcase */
                        }
                    }
                }],
                {entities: {Test: {[attachmentName]: {b: {}}}}},
                'AttachmentTypeMatch'
            ],
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        a: {
                            /* eslint-disable camelcase */
                            data: '', content_type: 'text/plain'
                            /* eslint-enable camelcase */
                        }
                    }
                }],
                {entities: {Test: {[attachmentName]: {b: {}, c: {}}}}},
                'AttachmentTypeMatch'
            ],
            // Attachments names should match their specification.
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        a: {
                            /* eslint-disable camelcase */
                            data: '', content_type: 'text/plain'
                            /* eslint-enable camelcase */
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    fileName: {pattern: /b/g, value: 'a'}
                                }
                            }
                        }
                    }
                },
                'AttachmentName'
            ],
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        a: {
                            /* eslint-disable camelcase */
                            data: '', content_type: 'text/plain'
                            /* eslint-enable camelcase */
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                a: {
                                    fileName: {invertedPattern: /a/g}
                                }
                            }
                        }
                    }
                },
                'InvertedAttachmentName'
            ],
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        /* eslint-disable camelcase */
                        a: {data: '', content_type: 'text/plain'},
                        b: {data: '', content_type: 'text/plain'}
                        /* eslint-enable camelcase */
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    fileName: {pattern: /a/}
                                }
                            }
                        }
                    }
                },
                'AttachmentTypeMatch'
            ],
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        /* eslint-disable camelcase */
                        a: {data: '', content_type: 'text/plain'},
                        b: {data: '', content_type: 'text/plain'}
                        /* eslint-enable camelcase */
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    fileName: {
                                        pattern: /[ab]/,
                                        invertedPattern: /a/
                                    }
                                }
                            }
                        }
                    }
                },
                'InvertedAttachmentName'
            ],
            // Attachments content type should match their specification.
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        /* eslint-disable camelcase */
                        a: {data: '', content_type: 'text/plain'},
                        b: {data: '', content_type: 'image/jpg'}
                        /* eslint-enable camelcase */
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    contentTypePattern: /text\/plain/,
                                    fileName: {pattern: /.*/}
                                }
                            }
                        }
                    }
                },
                'AttachmentContentType'
            ],
            // Attachments specified sizes should be ensured.
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        a: {
                            data: 'a', length: 1
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                a: {
                                    minimumSize: 2
                                }
                            }
                        }
                    }
                },
                'AttachmentMinimumSize'
            ],
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        a: {
                            data: 'abcd', length: 3
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                a: {
                                    maximumSize: 2
                                }
                            }
                        }
                    }
                },
                'AttachmentMaximumSize'
            ],
            // Overall attachments specified sizes should be ensured.
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        a: {
                            data: 'a', length: 1
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                a: {
                                    minimumAggregatedSize: 2
                                }
                            }
                        }
                    }
                },
                'AttachmentAggregatedMinimumSize'
            ],
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        a: {
                            data: 'abcd', length: 3
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                a: {
                                    maximumAggregatedSize: 2
                                }
                            }
                        }
                    }
                },
                'AttachmentAggregatedMaximumSize'
            ],
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        a: {
                            data: 'a', length: 1
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            _minimumAggregatedSize: 2,
                            [attachmentName]: {a: {}}
                        }
                    }
                },
                'AggregatedMinimumSize'
            ],
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        a: {
                            data: 'abcd', length: 3
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            _maximumAggregatedSize: 2,
                            [attachmentName]: {a: {}}
                        }
                    }
                },
                'AggregatedMaximumSize'
            ],
            // Attachments content type should not match inverted patterns.
            [
                [{
                    [typeName]: 'Test', [attachmentName]: {
                        /* eslint-disable camelcase */
                        a: {data: '', content_type: 'text/plain'},
                        b: {data: '', content_type: 'image/jpg'}
                        /* eslint-enable camelcase */
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    fileName: {pattern: /.*/},
                                    invertedContentTypePattern: [
                                        /text\/html/, 'image\\/.+'
                                    ]
                                }
                            }
                        }
                    }
                },
                'InvertedAttachmentContentType'
            ],
            // Attachment access constraints apply to the attachment itself.
            [
                [
                    {[typeName]: 'Test', [attachmentName]: {
                        // eslint-disable-next-line camelcase
                        a: {content_type: 'text/plain', data: 'Yg=='}
                    }},
                    {[typeName]: 'Test', [attachmentName]: {
                        // eslint-disable-next-line camelcase
                        a: {content_type: 'text/plain', data: 'YQ=='}
                    }}
                ],
                {entities: {Test: {[attachmentName]: {
                    a: {mutable: false}
                }}}},
                'Immutable'
            ],
            [
                [
                    {[typeName]: 'Test', [attachmentName]: {
                        // eslint-disable-next-line camelcase
                        a: {content_type: 'text/plain', data: 'YQ=='}
                    }},
                    {[typeName]: 'Test', b: 'old'}
                ],
                {entities: {Test: {
                    [attachmentName]: {a: {writable: false}}, b: {}
                }}},
                'Readonly'
            ],
            /*
                Incrementally updated attachments are validated together with
                the not removed ones of previous versions.
            */
            [
                [
                    {[typeName]: 'Test', [attachmentName]: {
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
                'AttachmentMaximum'
            ],
            [
                [
                    {[typeName]: 'Test', [attachmentName]: {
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
                    maximumAggregatedSize: 1,
                    updateStrategy: 'incremental'
                }}}}},
                'AttachmentAggregatedMaximumSize'
            ]
        ] as Array<ForbiddenTest>)(
            '%#. forbidden attachment validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            forbiddenTester
        )
        /// endregion
        // endregion
    }
})
