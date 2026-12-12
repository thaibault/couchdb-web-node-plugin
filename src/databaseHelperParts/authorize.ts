// -*- coding: utf-8 -*-
/** @module databaseHelperParts/authorize */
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
import type {Mapping} from 'clientnode'

import type {
    Document,
    ModelRolesMapping,
    NormalizedAttachmentRoles,
    NormalizedModelRoles,
    NormalizedRoles,
    SecuritySettings,
    SpecialPropertyNames,
    UserContext
} from '../type'

import {determineJSONEnvironment} from './environment'

import packageConfiguration from '../../package.json' with {type: 'json'}
// endregion
/**
 * Authorizes given document update against given mapping of allowed roles for
 * writing into corresponding model instances.
 * @param newDocument - Updated document.
 * @param oldDocument - If an existing document should be updated its given
 * here.
 * @param userContext - Contains meta information about currently acting user.
 * @param securitySettings - Database security settings.
 * @param modelRolesMapping - Allowed roles for given models.
 * @param read - Indicates whether a read or write of given document should be
 * authorized or not.
 * @param specialNames - Special names configuration.
 * @param contextPath - Path of properties leading to current document.
 * @param parentRoles - Roles of parent object when called recursively.
 * @param toJSON - JSON stringifier.
 * @param fromJSON - JSON parser.
 * @returns Throws an exception if authorization is not accepted and "true"
 * otherwise.
 */
export const authorize = (
    newDocument: Partial<Document>,
    oldDocument: null | Partial<Document> = null,
    userContext: Partial<UserContext> = {},
    securitySettings: Partial<SecuritySettings> = {
        admins: {names: [], roles: []}, members: {names: [], roles: []}
    },
    modelRolesMapping?: ModelRolesMapping,
    read = false,
    specialNames =
        packageConfiguration.webNode.couchdb.model.property.name.special as
            SpecialPropertyNames,
    contextPath: Array<string> = [],
    parentRoles: Array<string> = [],
    toJSON?: (value: unknown) => string,
    fromJSON?: (value: string) => unknown
): true => {
    // region ensure needed environment
    const {deepCopy} = determineJSONEnvironment(toJSON, fromJSON)

    const {
        id: idPropertyName,
        type: typePropertyName,
        attachment: attachmentsPropertyName,
        designDocumentNamePrefix,
        deleted: deletedPropertyName
    } = specialNames

    const modelType: string | undefined =
        newDocument[typePropertyName] as string | undefined ??
        (oldDocument && oldDocument[typePropertyName]) as string
    // endregion
    /*
        NOTE: Special documents and change sequences are not checked further
        since there is no specified model.
        If no special document given but missing type property further
        validation will complain.
    */
    if (!modelType)
        return true

    const operationType = read ? 'read': 'write'

    const baseRoles: NormalizedModelRoles = {
        properties: {},
        read: ['_admin', 'readonlyadmin'],
        write: ['_admin']
    }
    // A "readonlymember" is allowed to read all but design documents.
    if (!(
        Object.prototype.hasOwnProperty.call(newDocument, idPropertyName) &&
        (newDocument[idPropertyName] as string).startsWith(
            designDocumentNamePrefix
        ) &&
        !baseRoles.read.includes('readonlymember')
    ))
        baseRoles.read.push('readonlymember')

    if (!('name' in userContext))
        userContext.name = '"unknown"'

    let userRolesDescription: string
    let relevantRoles: Array<string> = []
    let relatedContextPathDescription =
        `You are trying to ${operationType} object of type "${modelType}".`

    if (userContext.roles?.length) {
        let modelRoles: NormalizedModelRoles = deepCopy(baseRoles)

        const userRoles = userContext.roles
        // region determine model specific roles
        let relevantModelRoles: Array<string> = modelRoles[operationType]
        if (
            modelRolesMapping &&
            modelType &&
            Object.prototype.hasOwnProperty.call(modelRolesMapping, modelType)
        ) {
            /**
             * Adds the basic read and write roles to given roles.
             * @param roles - Roles to extend in place.
             * @returns Given extended roles.
             */
            const extendWithBasicRoles = <T extends NormalizedRoles>(
                roles: T
            ): T => {
                for (const operation of ['read', 'write'] as const)
                    roles[operation] =
                        roles[operation].concat(baseRoles[operation])

                return roles
            }

            modelRoles = extendWithBasicRoles(deepCopy(
                modelRolesMapping[modelType]
            ))

            if (modelRoles.attachments)
                for (const roles of Object.values(
                    modelRoles.attachments
                ))
                    extendWithBasicRoles(roles)
            for (const roles of Object.values(modelRoles.properties))
                extendWithBasicRoles(roles)

            relevantModelRoles = modelRoles.inheritRoles ?
                parentRoles.length ?
                    parentRoles :
                    baseRoles[operationType] :
                modelRoles[operationType]
        } else if (parentRoles.length)
            relevantModelRoles = parentRoles
        // endregion
        /**
         * Stores given roles as relevant ones (in "relevantRoles") and checks
         * whether the current user has one of them.
         * @param roles - Roles to check.
         * @returns A boolean indicating whether the user is authorized.
         */
        const checkRoles = (roles: Array<string>): boolean => {
            relevantRoles = roles

            for (const userRole of userRoles)
                if (relevantRoles.includes(userRole))
                    return true

            return false
        }
        /**
         * Determines the roles relevant for given property and checks whether
         * the current user has one of them.
         * @param name - Property name.
         * @param propertyRoles - Property specific roles.
         * @returns A boolean indicating whether the user is authorized.
         */
        const checkProperty = (
            name: string, propertyRoles: Mapping<NormalizedRoles> = {}
        ): boolean =>
            checkRoles(
                Object.prototype.hasOwnProperty.call(propertyRoles, name) ?
                    propertyRoles[name][operationType] :
                    relevantModelRoles
            )
        /**
         * Determines the roles relevant for given file (by the attachment type
         * whose file name or file name patterns match) and checks whether the
         * current user has one of them.
         * @param fileName - Name of the file.
         * @param attachmentRoles - Attachment type specific roles.
         * @returns A boolean indicating whether the user is authorized.
         */
        const checkAttachment = (
            fileName: string,
            attachmentRoles: Mapping<NormalizedAttachmentRoles> = {}
        ): boolean => {
            for (const [type, roles] of Object.entries(attachmentRoles))
                if (
                    typeof roles.fileName === 'string' ?
                        roles.fileName === fileName :
                        roles.fileNamePatterns ?
                            roles.fileNamePatterns.some((pattern) =>
                                new RegExp(pattern).test(fileName)
                            ) :
                            type === fileName
                )
                    return checkRoles(roles[operationType])

            return checkRoles(relevantModelRoles)
        }

        const documentToAnalyze = newDocument[deletedPropertyName] ?
            oldDocument ?? {} :
            newDocument
        let authorized = true
        for (const [name, value] of Object.entries(documentToAnalyze)) {
            const localContextPath = contextPath.concat(name)
            relatedContextPathDescription =
                `You are trying to ${operationType} property ` +
                `"${localContextPath.join('.')}" of object having type ` +
                `"${modelType}".`
            authorized = false

            if (name === attachmentsPropertyName) {
                authorized = true
                for (const fileDescription of Object.keys(value as object)) {
                    const contextPath =
                        localContextPath.concat(fileDescription)
                    relatedContextPathDescription =
                        `You are trying to ${operationType} file on ` +
                        `property "${contextPath.join('.')}" of object ` +
                        `having type "${modelType}".`

                    authorized = checkAttachment(
                        fileDescription, modelRoles.attachments
                    )
                    if (!authorized)
                        break
                }
            } else if (checkProperty(name, modelRoles.properties)) {
                const propertyRoles =
                    Object.prototype.hasOwnProperty.call(
                        modelRoles.properties, name
                    ) ?
                        modelRoles.properties[name][operationType] :
                        relevantModelRoles
                /*
                    Model types specified for this property or "null" if
                    there is no specification for it.
                */
                const specifiedTypes: Array<string> | null =
                    modelRoles.propertyTypes &&
                    Object.prototype.hasOwnProperty.call(
                        modelRoles.propertyTypes, name
                    ) ?
                        modelRoles.propertyTypes[name] :
                        null
                const oldValue: unknown =
                    oldDocument && Object.prototype.hasOwnProperty.call(
                        oldDocument, name
                    ) ?
                        oldDocument[name] :
                        null
                const isArray = Array.isArray(value)

                for (const [index, nestedValue] of (
                    isArray ? value as Array<unknown> : [value]
                ).entries()) {
                    if (
                        nestedValue === null ||
                        typeof nestedValue !== 'object' ||
                        Array.isArray(nestedValue)
                    )
                        continue

                    const nestedDocument = nestedValue as Partial<Document>
                    const givenType: unknown =
                        nestedDocument[typePropertyName]
                    /*
                        NOTE: Specified model types take precedence over a
                        client given type: A given type is only respected if
                        it is one of the specified ones. Otherwise all
                        specified types have to authorize the nested value.
                    */
                    let types: Array<string>
                    if (specifiedTypes)
                        types =
                            typeof givenType === 'string' &&
                            specifiedTypes.includes(givenType) ?
                                [givenType] :
                                specifiedTypes
                    else
                        types = typeof givenType === 'string' ?
                            [givenType] :
                            []

                    const oldNestedValue = (
                        isArray ?
                            Array.isArray(oldValue) ?
                                oldValue[index] as unknown :
                                null :
                            oldValue
                    ) as null | Partial<Document>

                    for (const type of types)
                        authorize(
                            {...nestedDocument, [typePropertyName]: type},
                            (
                                oldNestedValue !== null &&
                                typeof oldNestedValue === 'object' &&
                                !Array.isArray(oldNestedValue)
                            ) ?
                                oldNestedValue :
                                null,
                            userContext,
                            securitySettings,
                            modelRolesMapping,
                            read,
                            specialNames,
                            isArray ?
                                localContextPath.concat(String(index)) :
                                localContextPath,
                            propertyRoles
                        )
                }

                authorized = true
            }

            if (!authorized)
                break
        }

        if (authorized)
            return true

        userRolesDescription =
            `Current user "${userContext.name ?? 'unknown'}" owns the ` +
            `following roles: "${userContext.roles.join('", "')}"`
        //
    } else
        userRolesDescription =
            `Current user "${userContext.name ?? 'unknown'}" doesn't own ` +
            'any role'

    const message =
        relatedContextPathDescription +
        ' Only users with a least one of these roles are allowed to ' +
        `perform requested ${operationType} action: "` +
        ([] as Array<string>)
            .concat(relevantRoles)
            .join('", "') +
        `". ${userRolesDescription}.`

    /* eslint-disable @typescript-eslint/only-throw-error,no-throw-literal */
    throw {
        unauthorized: message,

        error: 'unauthorized',
        message,
        name: 'unauthorized'
    }
    /* eslint-enable @typescript-eslint/only-throw-error,no-throw-literal */
}
