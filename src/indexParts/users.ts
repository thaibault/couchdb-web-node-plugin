// -*- coding: utf-8 -*-
/** @module indexParts/users */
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

import type {Connection, DatabaseError} from '../type'

import {globalContext, represent} from 'clientnode'
import PouchDB from 'pouchdb-node'

import {getConnectorOptions, log, waitWithTimeout} from '../helper'
import {isMatchingPassword} from '../server'

import type {LoadServiceContext} from './context'
// endregion
/**
 * Ensures presence of the configured global admin user if configured.
 * @param context - Values to act on.
 * @returns A promise resolving when finished.
 */
export const ensureAdminUser = async (
    context: Pick<LoadServiceContext, 'configuration' | 'couchdb' | 'urlPrefix'>
): Promise<void> => {
    const {configuration, couchdb, urlPrefix} = context

    if (configuration.couchdb.ensureAdminPresence) {
        /**
         * Creates the configured admin user via the admin configuration api.
         * @returns Promise resolving to the fetch response.
         */
        const createAdminUser = () => {
            void log.info(
                'No admin user available. Automatically creating admin user',
                `"${configuration.couchdb.admin.name}".`
            )

            if (!globalContext.fetch)
                throw new Error('Missing fetch implementation.')

            return globalContext.fetch(
                `${urlPrefix}/` +
                `${couchdb.server.runner.adminUserConfigurationPath}/` +
                configuration.couchdb.admin.name,
                {
                    body: `"${configuration.couchdb.admin.password}"`,
                    method: 'PUT'
                }
            )
        }

        const unauthenticatedUserDatabaseConnection =
            new couchdb.connector(
                `${urlPrefix}/_users`,
                getConnectorOptions(configuration.couchdb.connector)
            ) as Connection

        try {
            // NOTE: We check if we are in admin party mode.
            await unauthenticatedUserDatabaseConnection.allDocs({limit: 1})
            await createAdminUser()
        } catch (error) {
            /*
                If we get an "unauthorized" error, an admin user is already
                present.
            */
            if ((error as DatabaseError).name !== 'unauthorized')
                if ((error as DatabaseError).name === 'not_found')
                    await createAdminUser()
                else
                    void log.error(
                        `Can't check for admin user or create a new one:`,
                        `"${configuration.couchdb.admin.name}":`,
                        represent(error)
                    )
        } finally {
            await waitWithTimeout(
                unauthenticatedUserDatabaseConnection.close(),
                configuration.couchdb.closeTimeoutInSeconds,
                'unauthenticated user database client connection to close'
            )
        }

        // NOTE: Check if newly created admin user is able to log in.
        const authenticatedUserDatabaseConnection = new couchdb.connector(
            `${urlPrefix}/_users`,
            {
                ...getConnectorOptions(configuration.couchdb.connector),
                auth: {
                    username: configuration.couchdb.admin.name,
                    password: configuration.couchdb.admin.password
                }
            }
        ) as Connection

        try {
            await authenticatedUserDatabaseConnection.allDocs({limit: 1})
        } catch (error) {
            void log.error(
                `Can't login as admin user`,
                `"${configuration.couchdb.admin.name}":`,
                represent(error)
            )
        } finally {
            await waitWithTimeout(
                authenticatedUserDatabaseConnection.close(),
                configuration.couchdb.closeTimeoutInSeconds,
                'authenticated user database client connection to close'
            )
        }
    }
}
/**
 * Ensures presence of all configured regular users.
 * @param context - Values to act on.
 * @returns A promise resolving when finished.
 */
export const ensureUsers = async (
    context: Pick<LoadServiceContext, 'configuration' | 'couchdb' | 'urlPrefix'>
): Promise<void> => {
    const {configuration, couchdb, urlPrefix} = context

    if (configuration.couchdb.ensureUserPresence) {
        const userDatabaseConnection = new couchdb.connector(
            `${urlPrefix}/_users`,
            {
                ...getConnectorOptions(configuration.couchdb.connector),
                auth: {
                    username: configuration.couchdb.admin.name,
                    password: configuration.couchdb.admin.password
                }
            }
        ) as Connection

        try {
            for (const {name, password, roles} of configuration.couchdb.users) {
                /*
                    NOTE: A user without password can't log in and would
                    prevent a later configured password from being applied.
                */
                if (!password) {
                    void log.warn(
                        `Database user "${name}" has no password configured`,
                        'and will neither be created nor updated.'
                    )

                    continue
                }

                const id = `org.couchdb.user:${name}`

                let userDocument: (
                    PouchDB.Core.ExistingDocument<
                        Parameters<typeof isMatchingPassword>[0] &
                        {roles?: unknown}
                    > | null
                )
                try {
                    userDocument = await userDatabaseConnection.get(id)
                } catch (error) {
                    if ((error as {name: string}).name !== 'not_found')
                        throw new Error(
                            `Couldn't check for presence of user "${name}": ` +
                            represent(error),
                            {cause: error}
                        )

                    userDocument = null
                }

                if (userDocument) {
                    const updates: Mapping<unknown> = {}
                    if (!await isMatchingPassword(userDocument, password))
                        updates.password = password
                    /*
                        NOTE: Configured roles are authoritative so roles
                        added manually get removed.
                    */
                    const storedRoles = Array.isArray(userDocument.roles) ?
                        (userDocument.roles as Array<string>) :
                        []
                    if (
                        [...storedRoles].sort().join('\n') !==
                        [...roles].sort().join('\n')
                    )
                        updates.roles = roles

                    const updatedProperties = Object.keys(updates)
                    const description = updatedProperties.join(' and ')
                    if (updatedProperties.length === 0)
                        continue

                    void log.info(
                        `Update ${description} of`,
                        `database user "${name}".`
                    )

                    try {
                        await userDatabaseConnection.put({
                            ...userDocument, ...updates
                        })
                    } catch (error) {
                        throw new Error(
                            `Couldn't update ${description} of user` +
                            ` "${name}": ${represent(error)}`,
                            {cause: error}
                        )
                    }

                    continue
                }

                void log.info(`Create missing database user "${name}".`)

                try {
                    await userDatabaseConnection.put({
                        [configuration.couchdb.model.property.name.special.id]:
                            id,
                        name,
                        password,
                        roles,
                        type: 'user'
                    })
                } catch (error) {
                    throw new Error(
                        `Couldn't create missing user "${name}": ` +
                        represent(error),
                        {cause: error}
                    )
                }
            }
        } finally {
            await waitWithTimeout(
                userDatabaseConnection.close(),
                configuration.couchdb.closeTimeoutInSeconds,
                'user database client connection to close'
            )
        }
    }
}
