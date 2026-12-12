// -*- coding: utf-8 -*-
/** @module helper */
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
import type {Mapping, SecondParameter, ValueOf} from 'clientnode'

import type {
    AbortControllerStack,
    ModelRolesMapping,
    Roles,
    AttachmentData,
    BaseModel,
    Configuration,
    Connection,
    ConnectorConfiguration,
    CoreConfiguration,
    DatabaseConnectorConfiguration,
    DatabaseError,
    DatabaseResponse,
    DeleteIndexOptions,
    Document,
    FileDefinition,
    FullDocument,
    Index,
    InPlaceRunner,
    Model,
    ModelConfiguration,
    Models,
    NormalizedAttachmentRoles,
    NormalizedModelRoles,
    NormalizedRoles,
    PartialFullDocument,
    PropertyDefinition,
    PutDocument,
    Services,
    SpecialPropertyNames, TypeDefinition
} from './type'

import {
    copy,
    extend,
    format,
    isObject,
    Logger,
    NOOP,
    represent,
    timeout
} from 'clientnode'
import {catchError, lastValueFrom, map, of, retry, timer} from 'rxjs'
import {fromFetch} from 'rxjs/fetch'

import packageConfiguration from '../package.json' with {type: 'json'}
// endregion
/*
    Token to provide to "bulkDocs" method call to indicate id determination
    skip or not (depends on "skipLatestRevisionDetermining" configuration).
*/
export const TOGGLE_LATEST_REVISION_DETERMINING =
    Symbol('toggleLatestRevisionDetermining')
/*
    Maximum number of retries of a document with a latest ("0-latest" or
    "0-upsert") revision resulting in conflicts (e.g. by concurrent writes).
*/
export const MAXIMUM_NUMBER_OF_CONFLICT_RETRIES = 10

export const log = new Logger({name: 'web-node.couchdb'})
/**
 * Determines plugin to hook into any write operations.
 * @param configuration - This's plugin configuration object.
 * @returns A pouchdb plugin in object style.
 */
export const getPouchDBPlugin = (configuration: CoreConfiguration) => {
    const {
        id: idName,
        revision: revisionName,
        attachment: attachmentsPropertyName,
        deleted: deletedName
    } = configuration.model.property.name.special

    return {installCouchDBWebNodePlugin: function(
        this: Connection, description: string
    ) {
        if ((this as Partial<Connection>).bulkDocs) {
            const nativeBulkDocs =
                this.bulkDocs.bind(this)
            // Counts retries of documents within nested conflict retries.
            const numberOfConflictRetries =
                new WeakMap<PartialFullDocument, number>()

            this.bulkDocs = async (
                firstParameter: unknown,
                ...parameters: Array<unknown>
            ): Promise<Array<DatabaseError | DatabaseResponse>> => {
                void log.debug('BulkDocs called from:', description)

                // Normalize parameter to an array of documents.
                if (
                    isObject(firstParameter) &&
                    Object.keys(firstParameter).length === 1 &&
                    'docs' in firstParameter &&
                    Array.isArray(firstParameter.docs)
                )
                    firstParameter = firstParameter.docs

                const toggleLatestRevisionDetermining: boolean = (
                    parameters.length > 0 &&
                    parameters[parameters.length - 1] ===
                    TOGGLE_LATEST_REVISION_DETERMINING
                )
                const skipLatestRevisionDetermining: boolean =
                    toggleLatestRevisionDetermining ?
                        !configuration.skipLatestRevisionDetermining :
                        configuration.skipLatestRevisionDetermining
                if (toggleLatestRevisionDetermining)
                    parameters.pop()

                let data: Array<PartialFullDocument> = (
                    !Array.isArray(firstParameter) &&
                    isObject(firstParameter) &&
                    idName in firstParameter
                ) ?
                    [firstParameter] :
                    firstParameter as Array<PartialFullDocument>

                const chunkSize =
                    configuration.maximumNumberOfEntitiesInBulkOperation
                let results: Array<DatabaseError | DatabaseResponse> = []

                for (let index = 0; index < data.length; index += chunkSize) {
                    const chunk = data.slice(index, index + chunkSize)

                    const result = await nativeBulkDocs.call(
                        this,
                        chunk,
                        ...parameters as
                            [SecondParameter<Connection['bulkDocs']>]
                    )

                    results = results.concat(result)
                }

                const conflictingIndexes: Array<number> = []
                const conflicts: Array<PartialFullDocument> = []
                let index = 0
                for (const item of results) {
                    if (typeof data[index] === 'object')
                        if (
                            revisionName in data[index] &&
                            (item as DatabaseError).name === 'conflict' &&
                            ['0-latest', '0-upsert'].includes(
                                data[index][revisionName] as string
                            )
                        ) {
                            const numberOfRetries =
                                numberOfConflictRetries.get(data[index]) ?? 0
                            /*
                                NOTE: Ongoing conflicts are reported instead of
                                retrying endlessly.
                            */
                            if (
                                numberOfRetries <
                                MAXIMUM_NUMBER_OF_CONFLICT_RETRIES
                            ) {
                                numberOfConflictRetries.set(
                                    data[index], numberOfRetries + 1
                                )
                                conflicts.push(data[index])
                                conflictingIndexes.push(index)
                            }
                        } else if (
                            idName in data[index] &&
                            configuration.ignoreNoChangeError &&
                            'name' in item &&
                            item.name === 'forbidden' &&
                            'message' in item &&
                            (item.message as string).startsWith('NoChange:')
                        ) {
                            results[index] = {
                                id: data[index][idName], ok: true
                            }
                            if (!skipLatestRevisionDetermining)
                                results[index].rev =
                                    revisionName in data[index] &&
                                    !['0-latest', '0-upsert'].includes(
                                        data[index][revisionName] as string
                                    ) ?
                                        data[index][revisionName] :
                                        ((
                                                await this.get(
                                                    results[index].id as string
                                                )
                                            ) as
                                                unknown as
                                                FullDocument
                                        )[revisionName]
                        }

                    index += 1
                }

                if (conflicts.length) {
                    data = conflicts
                    if (toggleLatestRevisionDetermining)
                        parameters.push(TOGGLE_LATEST_REVISION_DETERMINING)

                    const retriedResults: Array<
                        DatabaseError | DatabaseResponse
                    > = await this.bulkDocs(
                        data,
                        ...parameters as
                            [SecondParameter<Connection['bulkDocs']>]
                    )
                    for (const retriedResult of retriedResults)
                        results[conflictingIndexes.shift() as number] =
                            retriedResult

                    for (const document of conflicts)
                        numberOfConflictRetries.delete(document)
                }

                return results
            }
        }
        this.post = this.put = async <Type extends Mapping<unknown>>(
            document: PutDocument<Type>,
            options?: PouchDB.Core.PutOptions | null
        ): Promise<DatabaseResponse> => {
            const result =
                (await this.bulkDocs([document], options))[0]

            if ((result as DatabaseError | undefined)?.name)
                /*
                    eslint-disable
                    @typescript-eslint/only-throw-error,no-throw-literal
                */
                throw result as DatabaseError
            /*
                eslint-enable
                @typescript-eslint/only-throw-error,no-throw-literal
            */

            return result as DatabaseResponse
        }
        this.remove = async (id: string, revision: string): Promise<
            DatabaseResponse
        > => this.put({
            [idName]: id,
            [revisionName]: revision,
            [deletedName]: true
        })
        if ((this as Partial<Connection>).putAttachment)
            this.putAttachment = async (
                id: string,
                attachmentName: string,
                revisionOrAttachment: AttachmentData | string,
                attachmentOrType: AttachmentData | string,
                type?: string
            ): Promise<DatabaseResponse> => {
                /*
                    NOTE: Like PouchDB the signature is determined by the
                    number of arguments since a revision and base64 encoded
                    data are both strings: "(id, name, revision, attachment,
                    type)" or "(id, name, attachment, type)".
                */
                let attachment: AttachmentData
                let revision: string
                if (type === undefined) {
                    attachment = revisionOrAttachment
                    revision = '0-latest'
                    type = attachmentOrType as string | undefined
                } else {
                    attachment = attachmentOrType
                    revision = revisionOrAttachment as string
                }

                return this.put({
                    [idName]: id,
                    [revisionName]: revision,
                    [attachmentsPropertyName]: {
                        [attachmentName]: {
                            /*
                                NOTE: We only need to set a content type to
                                avoid getting a warning.
                            */
                            // eslint-disable-next-line camelcase
                            content_type:
                                type ||
                                (attachment as Partial<Blob>).type ||
                                'application/octet-stream',
                            data: attachment
                        }
                    }
                })
            }
        if ((this as Partial<Connection>).removeAttachment)
            this.removeAttachment = async (
                id: string,
                attachmentName: string,
                revision: string
            ): Promise<DatabaseResponse> =>
                this.put({
                    [idName]: id,
                    [revisionName]: revision,
                    [attachmentsPropertyName]: {
                        [attachmentName]: {
                            /*
                                NOTE: We only need to set a content type to
                                avoid getting a warning.
                            */
                            // eslint-disable-next-line camelcase
                            content_type: 'application/octet-stream',
                            data: null as unknown as AttachmentData
                        }
                    }
                })
    }}
}
// region utility functions
/**
 * Deletes all generic indexes which do not correspond to a currently specified
 * model and indexable property anymore.
 * @param connection - Database connection.
 * @param models - Model specifications.
 * @param modelConfiguration - Model configuration.
 * @returns Promise resolving when all deprecated indexes have been deleted.
 */
export const removeDeprecatedIndexes = async (
    connection: Connection<object>,
    models: Models,
    modelConfiguration: ModelConfiguration
) => {
    const genericIndexes: Array<Index> =
        (await connection.getIndexes()).indexes
            .filter((index) =>
                index.name.endsWith('-GenericIndex')
            )

    for (const index of genericIndexes) {
        let exists = false
        for (const [modelName, model] of Object.entries(models))
            if (index.name.startsWith(`${modelName}-`)) {
                for (
                    const name of
                    determineGenericIndexablePropertyNames(
                        modelConfiguration, model
                    )
                )
                    if ([
                        `${modelName}-${name}-GenericIndex`,
                        `${modelName}-GenericIndex`
                    ].includes(index.name))
                        exists = true

                break
            }

        if (!exists)
            await connection.deleteIndex(index as DeleteIndexOptions)
    }
}
/**
 * Converts internal declarative database connector configuration object
 * into a database compatible one.
 * @param configuration - Connector configuration object.
 * @param abortControllerStack - Stack to put abort controllers to. Each fetch
 * call pops the most recently added controller and uses its signal.
 * @returns Database compatible configuration object.
 */
export const getConnectorOptions = (
    configuration: ConnectorConfiguration,
    abortControllerStack?: AbortControllerStack
): DatabaseConnectorConfiguration => {
    /*
        NOTE: We convert given fetch options into a fetch function wrapper
        which is than accepted by pouchdb's api.
    */
    /**
     * Merges given fetch options into the configured ones. If the abort
     * controller stack isn't empty, its last controller is removed from it
     * and its signal attached.
     * @param options - Fetch options to merge.
     * @returns Merged fetch options.
     */
    const getOptions = (options: RequestInit = {}) => {
        options = extend(true, copy(configuration.fetch), options)

        if (
            Array.isArray(abortControllerStack) &&
            abortControllerStack.length > 0
        )
            options.signal = abortControllerStack.pop()?.controller.signal

        return options
    }

    const KNOWN_ERRORS = new Map([
        [408, 'Request Timeout'],
        [425, 'Too Early'],
        [429, 'Too Many Requests'],
        [502, 'Bad Gateway'],
        [503, 'Service Unavailable'],
        [504, 'Gateway Timeout']
    ])

    return {
        ...configuration,
        fetch: ((
            url: RequestInfo, options?: RequestInit
        ): Promise<Response> => {
            const {
                numberOfRetries,
                retryIntervalInSeconds,
                exponentialBackoff,
                maximumRetryIntervalInSeconds
            } = configuration.fetchInterceptor

            // Provides a retry mechanism with configurable delay mechanism.
            const $result = fromFetch(url, getOptions(options)).pipe(
                map((response) => {
                    if (KNOWN_ERRORS.has(response.status))
                        // eslint-disable-next-line no-throw-literal
                        throw response as unknown as Error

                    return response
                }),
                retry({
                    count: numberOfRetries,
                    delay: (error, retryCount) => {
                        // Client side error will just be forwarded
                        if (typeof error.status !== 'number')
                            throw error

                        const httpError = error as Response

                        if (httpError.headers.has('retry-after')) {
                            const retryValue =
                                httpError.headers.get('retry-after')

                            if (typeof retryValue === 'string') {
                                const intervalInSeconds = parseInt(retryValue)
                                if (String(intervalInSeconds) === retryValue) {
                                    void log.info(
                                        `Retry in ${retryValue} seconds`,
                                        'according to given retry value.'
                                    )
                                    // We interpret value as seconds.
                                    return timer(intervalInSeconds * 1000)
                                }

                                const futureRetryMoment = new Date(retryValue)
                                if (!isNaN(futureRetryMoment.getTime())) {
                                    const now = new Date()
                                    if (now < futureRetryMoment) {
                                        if (
                                            (
                                                futureRetryMoment.getTime() -
                                                now.getTime()
                                            ) /
                                            1000 <
                                            maximumRetryIntervalInSeconds
                                        ) {
                                            void log.info(
                                                'Retry at',
                                                futureRetryMoment
                                                    .toUTCString(),
                                                'according to given retry',
                                                'value.'
                                            )

                                            return timer(futureRetryMoment)
                                        }

                                        void log.warn(
                                            'The recommended retry attempt is',
                                            futureRetryMoment.toUTCString(),
                                            'further in the future than the',
                                            'configured maximum wait time of',
                                            maximumRetryIntervalInSeconds,
                                            'seconds.'
                                        )
                                    } else
                                        void log.warn(
                                            'Given retry time recommendation',
                                            'from server is in the past and',
                                            'has to be ignored therefore.'
                                        )
                                }
                            }
                        }

                        const delayInSeconds = exponentialBackoff ?
                            Math.pow(2, retryCount - 1) *
                            retryIntervalInSeconds :
                            retryIntervalInSeconds

                        return timer(
                            Math.min(
                                delayInSeconds, maximumRetryIntervalInSeconds
                            ) *
                            1000
                        )
                    }
                }),
                /*
                    NOTE: After all retries the last response is given to the
                    client to handle it like any other unsuccessful response.
                */
                catchError((error: unknown) => {
                    if (
                        typeof (error as Partial<Response>).status ===
                            'number' &&
                        (error as Partial<Response>).headers
                    )
                        return of(error as Response)

                    throw error
                })
            )

            return lastValueFrom($result)
        })
    }
}
/**
 * Determines a representation for given plain object.
 * @param object - Object to represent.
 * @param maximumRepresentationTryLength - Maximum representation string to
 * process.
 * @param maximumRepresentationLength - Maximum length of returned
 * representation.
 * @returns Representation string.
 */
export const mayStripRepresentation = (
    object: unknown,
    maximumRepresentationTryLength: number,
    maximumRepresentationLength: number
): string => {
    const representation: string = represent(object)
    if (representation.length <= maximumRepresentationTryLength) {
        if (representation.length > maximumRepresentationLength)
            return (
                representation.substring(
                    0, maximumRepresentationLength - '...'.length
                ) +
                '...'
            )
    } else
        return 'DOCUMENT IS TOO BIG TO REPRESENT'

    return representation
}
/**
 * Updates/creates a design document in database with a validation function
 * set to given code.
 * @param databaseConnection - Database connection to use for document
 * updates.
 * @param documentName - Design document name.
 * @param documentData - Design document data.
 * @param description - Used to produce semantic logging messages.
 * @param doLogging - Enables logging.
 * @param idName - Property name for ids.
 * @param revisionName - Property name for revisions.
 * @param designDocumentNamePrefix - Document name prefix indicating deign
 * documents.
 * @returns Promise which will be resolved after given document has updated
 * successfully.
 */
export const ensureValidationDocumentPresence = async (
    databaseConnection: Connection,
    documentName: string,
    documentData: Mapping,
    description: string,
    doLogging = true,
    idName: SpecialPropertyNames['id'] = '_id',
    revisionName: SpecialPropertyNames['revision'] = '_rev',
    designDocumentNamePrefix = '_design/'
): Promise<void> => {
    const newDocument: Partial<Document> = {
        [idName]: `${designDocumentNamePrefix}${documentName}`,
        language: 'javascript',
        version: packageConfiguration.version,
        ...documentData
    }

    try {
        const oldDocument: Document = await databaseConnection.get(
            `${designDocumentNamePrefix}${documentName}`
        )
        newDocument[revisionName] = oldDocument[revisionName]

        await databaseConnection.put(newDocument)

        if (doLogging)
            void log.info(`${description} updated.`)
    } catch (error) {
        if (doLogging)
            if (
                (error as {error: string}).error === 'not_found' ||
                (error as {name: string}).name === 'not_found' ||
                (error as {message: string}).message === 'missing' ||
                (error as {reason: string}).reason === 'missing'
            )
                void log.info(`${description} not available. Create new one.`)
            else
                void log.info(
                    `${description} couldn't be updated:`,
                    `"${represent(error)}" create new one.`
                )
        try {
            await databaseConnection.put(newDocument)

            if (doLogging)
                void log.info(`${description} installed/updated.`)
        } catch (error) {
            throw new Error(
                `${description} couldn't be installed/updated: ` +
                `"${represent(error)}".`,
                {cause: error}
            )
        }
    }
}
/**
 * Initializes a database connection instance.
 * @param services - An object with stored service instances.
 * @param configuration - Mutable by plugins extended configuration object.
 * @param checkForDatabaseReachability - Indicates whether to check for
 * reachability of newly created database.
 * @returns Given and extended object of services.
 */
export const initializeConnection = async (
    services: Services,
    configuration: Configuration,
    checkForDatabaseReachability = true
): Promise<Services> => {
    const {couchdb} = services
    const config = configuration.couchdb

    const url = getEffectiveURL(config)

    /*
        NOTE: We have to connect remotely for a memory based database to avoid
        having multiple ones created per connector instance.
    */
    if (services.couchdb.server.expressPouchDBInstance) {
        // @ts-expect-error "pouchdb-validation" does not have a typings yet.
        couchdb.connection = new couchdb.connector(
            config.databaseName,
            couchdb.server.runner.configuration as
                InPlaceRunner['configuration']
        )
        couchdb.connection.installValidationMethods()
    } else
        // @ts-expect-error "pouchdb-validation" does not have a typings yet.
        couchdb.connection = new couchdb.connector(
            url, getConnectorOptions(config.connector)
        )

    couchdb.connection.installCouchDBWebNodePlugin('backend')
    couchdb.connection.setMaxListeners(Infinity)

    // region ensure database presence
    if (checkForDatabaseReachability)
        try {
            await couchdb.connection.allDocs({limit: 1})
        } catch (error) {
            throw new Error(
                `Database has not been installed yet: ${represent(error)}`,
                {cause: error}
            )
        }
    // endregion
    return services
}
/**
 * Determines the effective database URL to connect to based on given
 * configuration.
 * @param configuration - Couchdb configuration object.
 * @param withDatabase - Indicates whether the URL should contain the database
 * name or not.
 * @param withCredentials - Indicates whether the URL should contain the
 * credentials or not.
 * @returns The effective URL.
 */
export const getEffectiveURL = (
    configuration: CoreConfiguration,
    withDatabase = true,
    withCredentials = false
) => {
    const urlTemplate = /^https?:\/\//.test(configuration.url) ?
        configuration.url :
        `http://{1}${configuration.runner.host}:` +
        String(configuration.runner.port)

    return (
        format(
            urlTemplate,
            withCredentials ?
                `${configuration.admin.name}:` +
                `${configuration.admin.password}@` :
                ''
        ) +
        (withDatabase ? `/${configuration.databaseName}` : '')
    )
}
/**
 * Waits for given promise to be resolved or given timeout has been exceeded.
 * @param promise - Promise to wait for.
 * @param timeoutInSeconds - Timeout in seconds.
 * @param description - Used to produce semantic logging messages.
 * @returns A promise which will be resolved after given promise is resolved or
 * given timeout has been exceeded.
 */
export const waitWithTimeout = (
    promise: Promise<unknown>, timeoutInSeconds: number, description: string
): Promise<void> => {
    const timeoutPromise = timeout(timeoutInSeconds * 1000)

    return Promise.race([
        // Clear pending timer to not delay process exit.
        promise
            .finally(() => {
                timeoutPromise.clear()
            })
            .then(NOOP),
        /*
            NOTE: Settles only if the timeout has been reached so a cleared
            timer does not win the race against given promise.
        */
        new Promise<void>((resolve: () => void): void => {
            void timeoutPromise.then((cleared: boolean) => {
                if (cleared)
                    return

                void log.warn(
                    'Timeout of',
                    `${String(timeoutInSeconds)}.`,
                    `seconds reached while waiting for ${description}.`
                )
                resolve()
            })
        })
    ])
}
// endregion
// region model
/**
 * Determines a mapping of all models to roles who are allowed to edit
 * corresponding model instances.
 * @param modelConfiguration - Model specification object.
 * @returns The mapping object.
 */
export const determineModelRolesMapping = (
    modelConfiguration: ModelConfiguration
): ModelRolesMapping => {
    const {
        role: rolePropertyName, attachment: attachmentsPropertyName
    } = modelConfiguration.property.name.special
    const modelRolesMapping: ModelRolesMapping = {}
    const models: Models = applyModelsInheritance(modelConfiguration)

    for (const [modelName, model] of Object.entries(models)) {
        const propertyTypes: Mapping<Array<string>> = {}
        const modelRoles: NormalizedModelRoles = model[rolePropertyName] ?
            {
                properties: {},
                propertyTypes,

                ...normalizeRoles(model[rolePropertyName])
            } :
            /*
                NOTE: Models without own roles inherit the roles of their
                parent but nested models may specify own roles.
            */
            {
                inheritRoles: true,
                properties: {},
                propertyTypes,
                read: [],
                write: []
            }

        for (const [name, property] of Object.entries(model))
            if (isObject(property))
                if (name === attachmentsPropertyName) {
                    modelRoles.attachments = {}
                    for (const [
                        fileDescription, fileDefinition
                    ] of Object.entries(property) as Array<
                        [string, FileDefinition]
                    >)
                        if (fileDefinition.roles) {
                            const roles: NormalizedAttachmentRoles =
                                normalizeRoles(fileDefinition.roles)
                            /*
                                NOTE: Roles have to be assigned to
                                concrete file names which do not have to
                                match the attachment types name. Patterns
                                are serialized to be usable in the
                                database.
                            */
                            const {fileName} = fileDefinition
                            if (fileName?.value)
                                roles.fileName = fileName.value
                            else if (fileName?.pattern)
                                roles.fileNamePatterns =
                                    ([] as Array<RegExp | string>)
                                        .concat(fileName.pattern)
                                        .map((pattern): string =>
                                            typeof pattern === 'string' ?
                                                pattern :
                                                pattern.source
                                        )

                            modelRoles.attachments[
                                fileDescription
                            ] = roles
                        }
                } else {
                    if (property.roles)
                        modelRoles.properties[name] =
                            normalizeRoles(property.roles)

                    /*
                        NOTE: Nested documents have to be authorized
                        against their specified model types since a
                        client given type could be omitted or changed to
                        a model with less restrictive roles.
                    */
                    const types = new Set<string>()
                    for (const type of ([] as Array<unknown>)
                        .concat(property.type ?? [])
                        .flat()
                    )
                        if (typeof type === 'string') {
                            const typeName = type.endsWith('[]') ?
                                type.substring(0, type.length - 2) :
                                type
                            if (Object.prototype.hasOwnProperty.call(
                                models, typeName
                            ))
                                types.add(typeName)
                        }
                    if (types.size)
                        propertyTypes[name] = Array.from(types)
                }

        const hasNestedModels = Object.keys(propertyTypes).length > 0
        if (!hasNestedModels)
            delete modelRoles.propertyTypes
        if (
            model[rolePropertyName] ||
            hasNestedModels ||
            Object.keys(modelRoles.properties).length > 0 ||
            modelRoles.attachments &&
            Object.keys(modelRoles.attachments).length > 0
        )
            modelRolesMapping[modelName] = modelRoles
    }

    return modelRolesMapping
}
/**
 * Determines whether given value of a model is a property specification.
 * @param value - Value to analyze.
 * @returns Boolean indicating the case.
 */
export const isPropertyDefinition = (
    value: ValueOf<Model>
): value is PropertyDefinition =>
    isObject(value)
/**
 * Determines all property names which are indexable in a generic manner.
 * @param modelConfiguration - Model specification object.
 * @param model - Model to determine property names from.
 * @returns The mapping object.
 */
export const determineGenericIndexablePropertyNames = (
    modelConfiguration: ModelConfiguration, model: Model
): Array<string> => {
    const specialNames = modelConfiguration.property.name.special

    return (Object.keys(model) as Array<keyof Model>)
        .filter((name): boolean => {
            const specification = model[name]

            return (
                isPropertyDefinition(specification) &&
                Object.prototype.hasOwnProperty.call(
                    specification, 'index'
                ) &&
                specification.index ||
                isPropertyDefinition(specification) &&
                !(
                    Object.prototype.hasOwnProperty.call(
                        specification, 'index'
                    ) &&
                    !specification.index ||
                    modelConfiguration.property.name.reserved.concat(
                        specialNames.additional,

                        specialNames.role,

                        specialNames.attachment,

                        specialNames.conflict,

                        specialNames.constraint.execution,
                        specialNames.constraint.expression,

                        specialNames.deleted,
                        specialNames.deletedConflict,

                        specialNames.extend,

                        specialNames.maximumAggregatedSize,
                        specialNames.minimumAggregatedSize,

                        specialNames.oldType,

                        specialNames.id,
                        specialNames.revision,
                        specialNames.revisions,
                        specialNames.revisionsInformation,

                        specialNames.type,

                        specialNames.updateStrategy
                    ).includes(name) ||
                    specification.type &&
                    (
                        typeof specification.type === 'string' &&
                        specification.type.endsWith('[]') ||
                        Array.isArray(specification.type) &&
                        (specification.type as Array<string>).length &&
                        Array.isArray(
                            (specification.type as Array<string>)[0]
                        ) ||
                        Object.prototype.hasOwnProperty.call(
                            modelConfiguration.entities,
                            specification.type as string
                        )
                    )
                )
            )
        })
        .concat([specialNames.id, specialNames.revision] as Array<keyof Model>)
        .sort()
}
/**
 * Extend given model with all specified one.
 * @param model - Model to extend.
 * @param modelConfiguration - Model specification object.
 * @param _name - Model name to extend. Only needed for debugging purposes.
 * @returns Given model in extended version.
 */
export const applyModelInheritance = (
    model: Model, modelConfiguration: ModelConfiguration, _name = 'in-place'
): Partial<Model> => {
    const models = modelConfiguration.entities

    const extendPropertyName =
        modelConfiguration.property.name.special.extend

    if (Object.prototype.hasOwnProperty.call(models, '_base'))
        if (
            Object.prototype.hasOwnProperty.call(model, extendPropertyName) &&
            model[extendPropertyName]
        ) {
            if (
                !([] as Array<string>).concat(model[extendPropertyName])
                    .includes('_base')
            )
                (model[extendPropertyName] as Array<string>) =
                    ['_base'].concat(
                        model[extendPropertyName] as Array<string>
                    )
        } else
            (model[extendPropertyName] as unknown as string) = '_base'

    if (Object.prototype.hasOwnProperty.call(model, extendPropertyName)) {
        const originallyDeclaredExtensions =
            ([] as Array<string>).concat(
                model[extendPropertyName] as Array<string>
            )

        for (const modelNameToExtend of originallyDeclaredExtensions) {
            if (modelNameToExtend !== '_base')
                applyModelInheritance(
                    models[modelNameToExtend],
                    modelConfiguration,
                    modelNameToExtend
                )

            /*
                NOTE: We need to merge into model to change the given object
                in-place. Furthermore, we have to copy the initial model before
                merging it finally to avoid having the inherited overwrites in
                the final model object as well.
             */
            extend(true, model, models[modelNameToExtend], copy(model))

            model[extendPropertyName] = originallyDeclaredExtensions
        }

        delete model[extendPropertyName]
    }

    applyDefaultPropertyConfigurations(model, modelConfiguration)

    return model
}
/**
 * Apply default property definitions to given model.
 * @param model - Model to extends its properties.
 * @param modelConfiguration - Model configuration to take into account.
 * @returns Extended model.
 */
export const applyDefaultPropertyConfigurations = (
    model: Model, modelConfiguration: ModelConfiguration
) => {
    const specialNames = modelConfiguration.property.name.special

    for (const [name, propertyDefinition] of Object.entries(model))
        if (name === specialNames.attachment) {
            const fileDefinition =
                propertyDefinition as Mapping<FileDefinition>
            for (const [type, value] of Object.entries(fileDefinition))
                fileDefinition[type] = extend<FileDefinition>(
                    true,
                    copy(modelConfiguration.property.defaultDefinition),
                    value
                )
        } else if (
            !([
                specialNames.role,
                specialNames.constraint.execution,
                specialNames.constraint.expression,
                specialNames.extend,
                specialNames.maximumAggregatedSize,
                specialNames.minimumAggregatedSize,
                specialNames.oldType
            ] as Array<keyof BaseModel>)
                .includes(name as keyof BaseModel)
        ) {
            const property = extend(
                true,
                copy(modelConfiguration.property.defaultDefinition),
                propertyDefinition as PropertyDefinition
            )
            ;(model[name as keyof BaseModel] as PropertyDefinition) =
                property

            const types = ([] as Array<TypeDefinition>).concat(property.type)
            for (const type of types)
                if (!Array.isArray(type) && typeof type === 'object')
                    property.type = applyModelInheritance(
                        type, modelConfiguration
                    )
        }

    return model
}
/**
 * Extend default specification with specific one.
 * @param modelConfiguration - Model specification object.
 * @returns Models with extended specific specifications.
 */
export const applyModelsInheritance = (
    modelConfiguration: ModelConfiguration
): Models => {
    const models: Models = modelConfiguration.entities

    const {typePattern} = modelConfiguration.property.name

    for (const modelName of Object.keys(models)) {
        if (!(
            new RegExp(typePattern.public).test(modelName) ||
            new RegExp(typePattern.private).test(modelName)
        ))
            throw new Error(
                'Model names have to match ' +
                `"${typePattern.public}" or "${typePattern.private}" for ` +
                `xprivate one (given name: "${modelName}").`
            )

        if (modelName !== '_base')
            applyModelInheritance(
                models[modelName], modelConfiguration, modelName
            )
    }

    return models
}
/**
 * Convert given roles to its normalized representation.
 * @param roles - Unstructured role's description.
 * @returns Normalized roles representation.
 */
export const normalizeRoles = (
    roles: Roles
): NormalizedRoles => {
    if (Array.isArray(roles))
        return {read: roles, write: roles}

    if (typeof roles === 'object') {
        const result: NormalizedRoles = {read: [], write: []}

        for (const type of Object.keys(result))
            if (Object.prototype.hasOwnProperty.call(roles, type)) {
                const operationRoles = roles[type as 'read' | 'write']
                if (Array.isArray(operationRoles))
                    result[type as 'read' | 'write'] = operationRoles
                else if (typeof operationRoles === 'string')
                    result[type as 'read' | 'write'] = [operationRoles]
            }

        return result
    }

    return {read: [roles], write: [roles]}
}
// endregion
