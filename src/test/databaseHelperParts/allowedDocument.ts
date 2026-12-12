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
import type {Model} from '../../type'

import {describe, test} from '@jest/globals'

import {
    ADMIN_USER_CONTEXT,
    UPDATE_STRATEGIES,
    attachmentName,
    configuration,
    createValidationTesters,
    idName,
    revisionName,
    specialNames,
    typeName
} from './environment'
// endregion
describe('databaseHelper', () => {
    for (const updateStrategy of UPDATE_STRATEGIES) {
        const {adaptTests, allowedTester} =
            createValidationTesters(updateStrategy)

        // region allowed writes
        /// region general environment
        test.each(adaptTests([
            /*
                NOTE: Needed if we are able to validate "_users" table:

                [
                    [{type: 'user', [idName]: 'org.couchdb.user:test'}],
                    {},
                    {
                        fillUp: {
                            type: 'user',
                            [idName]: 'org.couchdb.user:test'
                        },
                        incremental: {
                            type: 'user', [idName]: 'org.couchdb.user:test'
                        },
                        replace: {
                            type: 'user', [idName]: 'org.couchdb.user:test'
                        }
                    }
                ],
                [
                    [
                        {type: 'user', [idName]: 'org.couchdb.user:test'},
                        {type: 'user', [idName]: 'org.couchdb.user:test'}
                    ],
                    {},
                    {
                        fillUp: {
                            type: 'user',
                            [idName]: 'org.couchdb.user:test'
                        },
                        incremental: {
                            type: 'user', [idName]: 'org.couchdb.user:test'
                        },
                        replace: {
                            type: 'user', [idName]: 'org.couchdb.user:test'
                        }
                    }
                ],
            */
            // It should be possible to remove existing documents.
            [
                [
                    {[typeName]: 'Test', _deleted: true},
                    {[typeName]: 'Test'}
                ],
                {entities: {Test: {}}},
                {
                    fillUp: {[typeName]: 'Test', _deleted: true},
                    incremental: {_deleted: true},
                    replace: {[typeName]: 'Test', _deleted: true}
                }
            ],
            /*
                It should be possible to migrate documents with non specified
                properties.
            */
            [
                [
                    {
                        a: 2,
                        [typeName]: 'Test',
                        [specialNames.updateStrategy]: 'migrate'
                    },
                    null,
                    ADMIN_USER_CONTEXT
                ],
                {entities: {Test: {}}},
                {
                    fillUp: {[typeName]: 'Test'},
                    incremental: {[typeName]: 'Test'},
                    replace: {[typeName]: 'Test'}
                }
            ],
            /*
                Administrators (e.g. automatic migrations) are allowed to
                change immutable properties via the "migrate" strategy.
            */
            [
                [
                    {
                        [typeName]: 'Test',
                        [specialNames.updateStrategy]: 'migrate',
                        a: '2'
                    },
                    {[typeName]: 'Test', a: '1'},
                    ADMIN_USER_CONTEXT
                ],
                {entities: {Test: {a: {mutable: false}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '2'},
                    incremental: {[typeName]: 'Test', a: '2'},
                    replace: {[typeName]: 'Test', a: '2'}
                }
            ],
            /*
                Skip test when already marked as tested via validated documents
                cache.
            */
            [
                [
                    {[idName]: '1', [revisionName]: '1'},
                    null,
                    {},
                    {
                        [configuration.couchdb.model.property.name
                            .validatedDocumentsCache
                        ]: new Set(['1-1'])
                    }
                ],
                {},
                {
                    fillUp: {[idName]: '1', [revisionName]: '1'},
                    incremental: {[idName]: '1', [revisionName]: '1'},
                    replace: {[idName]: '1', [revisionName]: '1'}
                }
            ],
            /*
                Check if nulled property resolved in correct behavior for all
                update strategies.
            */
            [
                [
                    {
                        [typeName]: 'Test',
                        [idName]: '1',
                        [revisionName]: '1',
                        a: null
                    },
                    {
                        [typeName]: 'Test',
                        [idName]: '1',
                        [revisionName]: '0',
                        a: 'a'
                    }
                ],
                {entities: {Test: {a: {}, [idName]: {type: 'string'}}}},
                {
                    fillUp: {
                        [typeName]: 'Test', [idName]: '1', [revisionName]: '1'
                    },
                    incremental: {[idName]: '1', [revisionName]: '1', a: null},
                    replace: {
                        [idName]: '1',
                        [revisionName]: '1',
                        [typeName]: 'Test'
                    }
                }
            ],
            /*
                Check if new property value resulted in correct behavior for
                all update strategies when "latest" is defined as revision.
            */
            [
                [
                    {
                        [typeName]: 'Test',
                        [revisionName]: '0-latest',
                        a: 'a'
                    },
                    {[typeName]: 'Test', [revisionName]: '1'}
                ],
                {entities: {Test: {a: {}}}},
                {
                    fillUp: {
                        [typeName]: 'Test',
                        [revisionName]: '1', a: 'a'
                    },
                    incremental: {[revisionName]: '1', a: 'a'},
                    replace: {[typeName]: 'Test', [revisionName]: '1', a: 'a'}
                }
            ],
            /*
                Check if new property value resulted in correct behavior for
                all update strategies when "upsert" is defined as revision.
            */
            [
                [
                    {
                        [typeName]: 'Test',
                        [revisionName]: '0-upsert',
                        a: 'a'
                    },
                    {[typeName]: 'Test', [revisionName]: '1'}
                ],
                {entities: {Test: {a: {}}}},
                {
                    fillUp: {
                        [typeName]: 'Test', [revisionName]: '1', a: 'a'
                    },
                    incremental: {[revisionName]: '1', a: 'a'},
                    replace: {[typeName]: 'Test', [revisionName]: '1', a: 'a'}
                }
            ],
            /*
                Check if non specified property value resulted in correct
                behavior for all update strategies.
            */
            [
                [{[typeName]: 'Test', [revisionName]: '0-upsert'}],
                {entities: {Test: {}}},
                {
                    fillUp: {[typeName]: 'Test'},
                    incremental: {[typeName]: 'Test'},
                    replace: {[typeName]: 'Test'}
                }
            ],
            /*
                Check if new property value resulted in correct behavior for
                all updated strategies.
            */
            [
                [
                    {[typeName]: 'Test', [revisionName]: '1', a: 'a'},
                    {[typeName]: 'Test', [revisionName]: '1'}
                ],
                {entities: {Test: {a: {}}}},
                {
                    fillUp: {
                        [typeName]: 'Test', [revisionName]: '1', a: 'a'
                    },
                    incremental: {[revisionName]: '1', a: 'a'},
                    replace: {[typeName]: 'Test', [revisionName]: '1', a: 'a'}
                }
            ],
            /*
                Only explicitly specified properties should be automatically
                filled up from old documents.
            */
            [
                [{[typeName]: 'Test', a: 1}, {[typeName]: 'Test', b: 2}],
                {
                    entities: {
                        Test: {
                            _updateStrategy: 'replace',
                            [specialNames.additional]: {type: 'any'}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 1},
                    incremental: {[typeName]: 'Test', a: 1},
                    replace: {[typeName]: 'Test', a: 1}
                }
            ],
            /*
                Only explicitly specified properties should be automatically
                filled up from old documents except we defined it differently.
            */
            [
                [{[typeName]: 'Test', a: 1}, {[typeName]: 'Test', b: 2}],
                {
                    entities: {
                        Test: {
                            _updateStrategy: 'fillUp',
                            [specialNames.additional]: {type: 'any'}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 1, b: 2},
                    incremental: {[typeName]: 'Test', a: 1, b: 2},
                    replace: {[typeName]: 'Test', a: 1, b: 2}
                }
            ],
            // Nested documents can specify their own update strategy.
            [
                [
                    {
                        [typeName]: 'Test',
                        a: {[specialNames.updateStrategy]: 'fillUp', c: 'c'}
                    },
                    {[typeName]: 'Test', a: {b: 'b'}}
                ],
                {entities: {
                    Nested: {b: {nullable: true}, c: {nullable: true}},
                    Test: {a: {type: 'Nested'}}
                }},
                {
                    fillUp: {[typeName]: 'Test', a: {b: 'b', c: 'c'}},
                    incremental: {a: {b: 'b', c: 'c'}},
                    replace: {[typeName]: 'Test', a: {b: 'b', c: 'c'}}
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        a: {
                            [specialNames.ignoreIfNoOldDocument]: true,
                            c: 'c'
                        }
                    },
                    {[typeName]: 'Test', a: {b: 'b'}}
                ],
                {entities: {
                    Nested: {b: {nullable: true}, c: {nullable: true}},
                    Test: {a: {type: 'Nested'}}
                }},
                {
                    fillUp: {[typeName]: 'Test', a: {b: 'b', c: 'c'}},
                    incremental: {a: {c: 'c'}},
                    replace: {[typeName]: 'Test', a: {c: 'c'}}
                }
            ],
            /*
                Updates of already removed nested documents are ignored while
                all other changes are kept.
            */
            [
                [
                    {
                        [typeName]: 'Test',
                        a: {
                            [specialNames.ignoreIfNoOldDocument]: true,
                            b: 'b'
                        },
                        c: 'new'
                    },
                    {[typeName]: 'Test', c: 'old'}
                ],
                {entities: {
                    Nested: {b: {nullable: true}},
                    Test: {a: {type: 'Nested'}, c: {nullable: true}}
                }},
                {
                    fillUp: {[typeName]: 'Test', c: 'new'},
                    incremental: {c: 'new'},
                    replace: {[typeName]: 'Test', c: 'new'}
                }
            ],
            /*
                A property specific update strategy only holds for that
                property (and its nested items) but not for following ones.
            */
            [
                [
                    {[typeName]: 'Test', c: 'newC'},
                    {[typeName]: 'Test', a: 'oldA', b: 'oldB', c: 'oldC'}
                ],
                {entities: {Test: {
                    a: {updateStrategy: 'fillUp'},
                    b: {nullable: true},
                    c: {}
                }}},
                {
                    fillUp: {
                        [typeName]: 'Test', a: 'oldA', b: 'oldB', c: 'newC'
                    },
                    incremental: {a: 'oldA', c: 'newC'},
                    replace: {[typeName]: 'Test', a: 'oldA', c: 'newC'}
                }
            ]
        ]))(
            '%#. allowed general environment validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        /// region model
        test.each(adaptTests([
            /*
                Check if document without properties but type declaration can
                be created.
            */
            [
                [{[typeName]: 'Test'}],
                {entities: {Test: {}}},
                {
                    fillUp: {[typeName]: 'Test'},
                    incremental: {[typeName]: 'Test'},
                    replace: {[typeName]: 'Test'}
                }
            ],
            // Check if reserved can be used as property definition.
            [
                [{[typeName]: 'Test'}],
                {entities: {Test: {class: {}}}},
                {
                    fillUp: {[typeName]: 'Test'},
                    incremental: {[typeName]: 'Test'},
                    replace: {[typeName]: 'Test'}
                }
            ],
            /*
                Check if old and new property values are merged according to
                different update strategies.
            */
            [
                [
                    {[typeName]: 'Test', b: 'b'},
                    {[typeName]: 'Test', a: '2'}
                ],
                {entities: {Test: {a: {}, b: {}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '2', b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', b: 'b'}
                }
            ],
            /*
                Check if existing property value can be update in with all
                update strategies.
            */
            [
                [
                    {[typeName]: 'Test', a: '3'},
                    {[typeName]: 'Test', a: '2'}
                ],
                {entities: {Test: {a: {}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '3'},
                    incremental: {a: '3'},
                    replace: {[typeName]: 'Test', a: '3'}
                }
            ],
            /*
                Check if properties with nested type declaration are merged
                according to different update strategies.
            */
            [
                [{[typeName]: 'Test', a: {[typeName]: '_test'}}],
                {entities: {Test: {a: {type: '_test'}}, _test: {}}},
                {
                    fillUp: {[typeName]: 'Test'},
                    incremental: {[typeName]: 'Test'},
                    replace: {[typeName]: 'Test'}
                }
            ],
            /*
                Check if properties with nested type declaration are merged
                according to different update strategies.
            */
            [
                [
                    {[typeName]: 'Test', a: {[typeName]: '_test'}, b: 'b'},
                    {[typeName]: 'Test', a: {b: 'b'}}
                ],
                {entities: {
                    Test: {a: {type: '_test'}, b: {}}, _test: {b: {}}
                }},
                {
                    fillUp: {[typeName]: 'Test', a: {b: 'b'}, b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', b: 'b'}
                }
            ],
            /*
                Check if properties with nested in-place type declaration are
                merged according to different update strategies.
            */
            [
                [{[typeName]: 'Test', a: {b: 'b', c: 'c'}}],
                {entities: {Test: {a: {type: {b: {}, c: {}} as Model}}}},
                {
                    fillUp: {[typeName]: 'Test', a: {b: 'b', c: 'c'}},
                    incremental: {[typeName]: 'Test', a: {b: 'b', c: 'c'}},
                    replace: {[typeName]: 'Test', a: {b: 'b', c: 'c'}}
                }
            ]
        ]))(
            '%#. allowed model validateDocumentUpdate (with update strategy ' +
            `"${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        /// region hooks
        test.each(adaptTests([
            // region on create
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {a: {createExpression: `'2'`}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '2'},
                    incremental: {[typeName]: 'Test', a: '2'},
                    replace: {[typeName]: 'Test', a: '2'}
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        test: {
                            /* eslint-disable camelcase */
                            data: 'payload', content_type: 'text/plain'
                            /* eslint-enable camelcase */
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                test: {
                                    createExpression: `
                                        (
                                            attachmentsTarget[name].data +=
                                                ' footer'
                                        ) &&
                                        attachmentsTarget[name]
                                    `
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
                                content_type: 'text/plain',
                                data: 'payload footer'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    incremental: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                data: 'payload footer'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                data: 'payload footer'
                                /* eslint-enable camelcase */
                            }
                        }
                    }
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                data: 'payload', content_type: 'text/plain'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    {[typeName]: 'Test'}
                ],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                test: {
                                    createExpression: `
                                        (
                                            attachmentsTarget[name].data +=
                                                ' footer'
                                        ) &&
                                        attachmentsTarget[name]
                                    `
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
                                data: 'payload', content_type: 'text/plain'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    incremental: {
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                data: 'payload', content_type: 'text/plain'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                data: 'payload', content_type: 'text/plain'
                                /* eslint-enable camelcase */
                            }
                        }
                    }
                }
            ],
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {a: {createExecution: `return '2'`}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '2'},
                    incremental: {[typeName]: 'Test', a: '2'},
                    replace: {[typeName]: 'Test', a: '2'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: '3', b: 'b'},
                    {[typeName]: 'Test', a: '3'}
                ],
                {
                    entities: {
                        Test: {
                            a: {createExecution: `return '2'`},
                            b: {}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: '3', b: 'b'},
                    incremental: {b: 'b'},
                    replace: {[typeName]: 'Test', a: '3', b: 'b'}
                }
            ],
            // endregion
            // region on update
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {a: {updateExpression: `'2'`}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '2'},
                    incremental: {[typeName]: 'Test', a: '2'},
                    replace: {[typeName]: 'Test', a: '2'}
                }
            ],
            [
                [{[typeName]: 'Test', a: ''}],
                {entities: {Test: {a: {updateExecution: `return '2'`}}}},
                {
                    fillUp: {[typeName]: 'Test', a: '2'},
                    incremental: {[typeName]: 'Test', a: '2'},
                    replace: {[typeName]: 'Test', a: '2'}
                }
            ],
            [
                [
                    {[typeName]: 'Test', a: '1', b: ''},
                    {[typeName]: 'Test', a: '2'}
                ],
                {
                    entities: {
                        Test: {
                            a: {updateExpression: `'2'`},
                            b: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: '2', b: ''},
                    incremental: {b: ''},
                    replace: {[typeName]: 'Test', a: '2', b: ''}
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        test: {
                            /* eslint-disable camelcase */
                            content_type: 'text/plain',
                            data: 'payload'
                            /* eslint-enable camelcase */
                        }
                    }
                }],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                test: {
                                    updateExpression: `
                                        (
                                            attachmentsTarget[name].data +=
                                                ' footer'
                                        ) &&
                                        attachmentsTarget[name]
                                    `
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
                                content_type: 'text/plain',
                                data: 'payload footer'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    incremental: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                data: 'payload footer'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                data: 'payload footer'
                                /* eslint-enable camelcase */
                            }
                        }
                    }
                }
            ],
            [
                [
                    {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                data: 'payload'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    {[typeName]: 'Test'}
                ],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                test: {
                                    updateExpression: `
                                        (
                                            attachmentsTarget[name].data +=
                                                ' footer'
                                        ) &&
                                        attachmentsTarget[name]
                                    `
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
                                content_type: 'text/plain',
                                data: 'payload footer'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    incremental: {
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                data: 'payload footer'
                                /* eslint-enable camelcase */
                            }
                        }
                    },
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            test: {
                                /* eslint-disable camelcase */
                                content_type: 'text/plain',
                                data: 'payload footer'
                                /* eslint-enable camelcase */
                            }
                        }
                    }
                }
            ],
            [
                [{[typeName]: 'Test', a: ''}, {[typeName]: 'Test'}],
                {
                    entities: {
                        Test: {
                            [attachmentName]: {
                                data: {
                                    updateExpression: `
                                        (
                                            attachmentsTarget[name].data +=
                                                ' footer'
                                        ) &&
                                        attachmentsTarget[name]
                                    `
                                }
                            },
                            a: {emptyEqualsNull: false}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: ''},
                    incremental: {a: ''},
                    replace: {[typeName]: 'Test', a: ''}
                }
            ],
            // endregion
            /*
                region document hooks replacing the document before its
                properties are checked
            */
            /*
                NOTE: Property constraints and hooks have to see the document
                and model name a document hook produced, not the given ones.
            */
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {Test: {
                    [specialNames.create.expression]:
                        `({...newDocument, b: 'replaced'})`,
                    a: {constraintExpression: {
                        evaluation: `newDocument.b === 'replaced'`
                    }},
                    b: {}
                }}},
                {
                    fillUp: {[typeName]: 'Test', a: 'a', b: 'replaced'},
                    incremental: {[typeName]: 'Test', a: 'a', b: 'replaced'},
                    replace: {[typeName]: 'Test', a: 'a', b: 'replaced'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 'a'}],
                {entities: {Test: {
                    [specialNames.update.expression]:
                        `({...newDocument, b: 'replaced'})`,
                    a: {
                        constraintExpression: {
                            evaluation: `newDocument.b === 'replaced'`
                        },
                        updateExpression: `newDocument.b`
                    },
                    b: {}
                }}},
                {
                    fillUp: {
                        [typeName]: 'Test', a: 'replaced', b: 'replaced'
                    },
                    incremental: {
                        [typeName]: 'Test', a: 'replaced', b: 'replaced'
                    },
                    replace: {
                        [typeName]: 'Test', a: 'replaced', b: 'replaced'
                    }
                }
            ],
            /*
                A document hook changing the model type continues with the
                new model: its own hooks and property specifications apply.
            */
            [
                [{[typeName]: 'Test'}],
                {entities: {
                    Other: {
                        [specialNames.create.expression]:
                            `({...newDocument, b: 'b'})`,
                        a: {createExpression: 'modelName'},
                        b: {}
                    },
                    Test: {
                        [specialNames.create.expression]:
                            `({...newDocument, [typeName]: 'Other'})`
                    }
                }},
                {
                    fillUp: {[typeName]: 'Other', a: 'Other', b: 'b'},
                    incremental: {[typeName]: 'Other', a: 'Other', b: 'b'},
                    replace: {[typeName]: 'Other', a: 'Other', b: 'b'}
                }
            ],
            /*
                Expressions have to see the revision (and id) of the document a
                document hook produced.
            */
            [
                [{[typeName]: 'Test', [revisionName]: '1-a'}],
                {entities: {Test: {
                    [specialNames.create.expression]:
                        `({...newDocument, [revisionName]: '2-b'})`,
                    a: {createExpression: 'revision'}
                }}},
                {
                    fillUp: {
                        [typeName]: 'Test', [revisionName]: '2-b', a: '2-b'
                    },
                    incremental: {
                        [typeName]: 'Test', [revisionName]: '2-b', a: '2-b'
                    },
                    replace: {
                        [typeName]: 'Test', [revisionName]: '2-b', a: '2-b'
                    }
                }
            ],
            [
                [{[typeName]: 'Test', [revisionName]: '1-a'}],
                {entities: {Test: {
                    [specialNames.update.expression]:
                        `({...newDocument, [revisionName]: '2-b'})`,
                    a: {updateExpression: 'revision', runUpdateHookAlways: true}
                }}},
                {
                    fillUp: {
                        [typeName]: 'Test', [revisionName]: '2-b', a: '2-b'
                    },
                    incremental: {
                        [typeName]: 'Test', [revisionName]: '2-b', a: '2-b'
                    },
                    replace: {
                        [typeName]: 'Test', [revisionName]: '2-b', a: '2-b'
                    }
                }
            ],
            // endregion
            // region scope helpers
            // Given document's attachments have to be checked.
            [
                [{[typeName]: 'Test'}],
                {entities: {Test: {a: {createExpression: `String(
                    attachmentWithPrefixExists(
                        'te',
                        {[specialNames.attachment]: {test: {data: 'x'}}}
                    )
                )`}}}},
                {
                    fillUp: {[typeName]: 'Test', a: 'true'},
                    incremental: {[typeName]: 'Test', a: 'true'},
                    replace: {[typeName]: 'Test', a: 'true'}
                }
            ],
            [
                [{
                    [typeName]: 'Test',
                    [attachmentName]: {
                        // eslint-disable-next-line camelcase
                        test: {content_type: 'text/plain', data: ''}
                    }
                }],
                {entities: {Test: {
                    [attachmentName]: {test: {}},
                    a: {createExpression: `[
                        getFileNameByPrefix('te'),
                        getFileNameByPrefix(),
                        getFileNameByPrefix('missing'),
                        attachmentWithPrefixExists('te'),
                        attachmentWithPrefixExists('missing'),
                        getDateTime(1).getTime(),
                        getDateTime('1970-01-01T00:00:02.000Z').getTime()
                    ].join()`}
                }}},
                {
                    fillUp: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            // eslint-disable-next-line camelcase
                            test: {content_type: 'text/plain', data: ''}
                        },
                        a: 'test,test,,true,false,1000,2000'
                    },
                    incremental: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            // eslint-disable-next-line camelcase
                            test: {content_type: 'text/plain', data: ''}
                        },
                        a: 'test,test,,true,false,1000,2000'
                    },
                    replace: {
                        [typeName]: 'Test',
                        [attachmentName]: {
                            // eslint-disable-next-line camelcase
                            test: {content_type: 'text/plain', data: ''}
                        },
                        a: 'test,test,,true,false,1000,2000'
                    }
                }
            ]
            // endregion
        ]))(
            '%#. allowed hooks validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        /// region constraint
        test.each(adaptTests([
            [
                [{[typeName]: 'Test', a: 'a', b: 'b'}],
                {
                    entities: {
                        Test: {
                            _constraintExpressions: [{evaluation: 'true'}],
                            a: {},
                            b: {}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 'a', b: 'b'},
                    incremental: {[typeName]: 'Test', a: 'a', b: 'b'},
                    replace: {[typeName]: 'Test', a: 'a', b: 'b'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 'a', b: 'b'}],
                {
                    entities: {
                        Test: {
                            _constraintExecutions: [{
                                description:
                                    '`Always valid: "${newDocument.a}".`',
                                evaluation: 'return true'
                            }],
                            a: {},
                            b: {}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 'a', b: 'b'},
                    incremental: {[typeName]: 'Test', a: 'a', b: 'b'},
                    replace: {[typeName]: 'Test', a: 'a', b: 'b'}
                }
            ],
            [
                [{[typeName]: 'Test', a: 'a', b: 'a'}],
                {
                    entities: {
                        Test: {
                            _constraintExpressions: [{
                                evaluation: 'newDocument.a === newDocument.b'
                            }],
                            a: {},
                            b: {}
                        }
                    }
                },
                {
                    fillUp: {[typeName]: 'Test', a: 'a', b: 'a'},
                    incremental: {[typeName]: 'Test', a: 'a', b: 'a'},
                    replace: {[typeName]: 'Test', a: 'a', b: 'a'}
                }
            ]
        ]))(
            '%#. allowed constraint validateDocumentUpdate ' +
            `(with update strategy "${updateStrategy}")`,
            allowedTester
        )
        /// endregion
        // endregion
    }
})
