// -*- coding: utf-8 -*-
/** @module indexParts/databaseConfiguration */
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

import type {BinaryRunner} from '../type'

import {globalContext, represent} from 'clientnode'

import {log} from '../helper'

import type {LoadServiceContext} from './context'
// endregion
/**
 * Applies the configured database server and rest api configuration.
 * @param context - Values to act on.
 * @returns A promise resolving when finished.
 */
export const applyDatabaseConfiguration = async (
    context: Pick<
        LoadServiceContext,
        'authorizationHeader' | 'configuration' | 'couchdb' | 'urlPrefix'
    >
): Promise<void> => {
    const {authorizationHeader, configuration, couchdb, urlPrefix} = context

    if (!globalContext.fetch)
        throw new Error('Missing fetch implementation.')

    if (
        configuration.couchdb.model.updateConfiguration &&
        !(Object.prototype.hasOwnProperty.call(
            couchdb.server.runner, 'packages'
        ))
    ) {
        const runner = couchdb.server.runner as BinaryRunner
        for (const prefix of runner.configuration.prefixes)
            for (const [subPath, value] of Object.entries(
                runner.configuration.values
            )) {
                const fullPath =
                    `/${prefix}${prefix.trim() ? '/' : ''}${subPath}`
                // NOTE: CouchDB configuration values are strings.
                const desiredValue = typeof value === 'string' ?
                    value :
                    JSON.stringify(value)
                const url = `${urlPrefix}${fullPath}`

                let response: Response | undefined
                try {
                    response = await globalContext.fetch(
                        url, {headers: authorizationHeader}
                    )
                } catch (error) {
                    void log.warn(
                        `Configuration "${fullPath}" (with desired value`,
                        `[${represent(value)}]) couldn't be determined:`,
                        represent(error)
                    )
                }

                if (response)
                    if (response.ok) {
                        let changeNeeded = true
                        /*
                            NOTE: CouchDB stores and responds configuration
                            values as JSON encoded strings.
                        */
                        if (typeof response.json === 'function')
                            try {
                                changeNeeded = desiredValue !==
                                    await response.json() as unknown
                            } catch (error) {
                                void log.warn(
                                    'Error checking current value of',
                                    `"${fullPath}" to be`,
                                    `[${represent(value)}]:`,
                                    represent(error)
                                )
                            }

                        if (changeNeeded)
                            try {
                                await globalContext.fetch(
                                    url,
                                    {
                                        body: JSON.stringify(desiredValue),
                                        headers: authorizationHeader,
                                        method: 'PUT'
                                    }
                                )
                            } catch (error) {
                                void log.error(
                                    `Configuration "${fullPath}" couldn't be`,
                                    `applied to [${represent(value)}]:`,
                                    represent(error)
                                )
                            }
                        else
                            void log.info(
                                `Configuration "${fullPath}" is already set`,
                                `to desired value [${represent(value)}].`
                            )
                    } else
                        void log.info(
                            `Configuration "${fullPath}" does not exist`,
                            `(desired value [${represent(value)}]). Response`,
                            `code is ${String(response.status)}.`
                        )
            }
    }
}
/**
 * Ensures presence of the configured database security settings.
 * @param context - Values to act on.
 * @returns A promise resolving when finished.
 */
export const ensureSecuritySettings = async (
    context: Pick<LoadServiceContext, 'configuration' | 'headers' | 'urlPrefix'>
): Promise<void> => {
    const {configuration, headers, urlPrefix} = context

    if (!globalContext.fetch)
        throw new Error('Missing fetch implementation.')

    if (configuration.couchdb.ensureSecuritySettingsPresence) {
        const {headers: givenAuthorizationHeaders} = await globalContext.fetch(
            `${urlPrefix}/_session`,
            {
                body: JSON.stringify({
                    name: configuration.couchdb.admin.name,
                    password: configuration.couchdb.admin.password
                }),
                headers: {...headers},
                method: 'POST'
            }
        )
        const authorizationHeader = {
            Cookie: givenAuthorizationHeaders.get('set-cookie') as string
        }

        const securityConfigurations = configuration.couchdb.security
        for (const [databaseName, securityObject] of Object.entries(
            securityConfigurations
        )) {
            if (databaseName === '_default')
                continue

            const fullSecurityObject = securityObject
            if (databaseName !== '_users') {
                if (!fullSecurityObject.admins)
                    fullSecurityObject.admins = {names: [], roles: []}

                if (securityConfigurations._default.admins) {
                    if (securityConfigurations._default.admins.names)
                        fullSecurityObject.admins.names =
                            securityConfigurations._default.admins.names.concat(
                                fullSecurityObject.admins.names ?? []
                            )
                    if (securityConfigurations._default.admins.roles)
                        fullSecurityObject.admins.roles =
                            securityConfigurations._default.admins.roles.concat(
                                fullSecurityObject.admins.roles ?? []
                            )
                }

                if (!fullSecurityObject.members)
                    fullSecurityObject.members = {names: [], roles: []}

                if (securityConfigurations._default.members) {
                    if (securityConfigurations._default.members.names)
                        fullSecurityObject.members.names =
                            securityConfigurations._default.members.names
                                .concat(fullSecurityObject.members.names ?? [])
                    if (securityConfigurations._default.members.roles)
                        fullSecurityObject.members.roles =
                            securityConfigurations._default.members.roles
                                .concat(fullSecurityObject.members.roles ?? [])
                }
            }

            void log.info(
                `Apply security settings for database "${databaseName}":`,
                represent(fullSecurityObject)
            )

            try {
                /*
                    NOTE: As a needed side effect:
                    This clears preexisting document references in

                    "securitySettings[
                        configuration.couchdb.model.property.name
                            .validatedDocumentsCache
                    ]".
                */
                const response = await globalContext.fetch(
                    `${urlPrefix}/${databaseName}/_security`,
                    {
                        body: JSON.stringify(fullSecurityObject),
                        headers: {...headers, ...authorizationHeader},
                        method: 'PUT'
                    }
                )

                if (!response.ok)
                    throw new Error(response.statusText)
            } catch (error) {
                void log.error(
                    `Security object for database "${databaseName}" couldn't`,
                    `be applied:`,
                    represent(error)
                )
            }
        }
    }
}
