// -*- coding: utf-8 -*-
/** @module indexParts/context */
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

import type {Semaphore} from 'clientnode'

import type {
    Configuration,
    CoreConfiguration,
    CouchDB,
    Models,
    Services,
    SpecialPropertyNames,
    State
} from '../type'
// endregion
/**
 * Values the pre-loading service parts act on.
 * @property configuration - Plugin configuration.
 * @property couchdb - Plugin service.
 */
export interface PreLoadServiceContext {
    configuration: CoreConfiguration
    couchdb: CouchDB
}
/**
 * Values the loading service parts act on.
 * @property authorizationHeader - Header to authorize as admin user.
 * @property configuration - Application configuration.
 * @property couchdb - Plugin service.
 * @property databaseHelperCode - Code of the database helper to use in
 * design documents.
 * @property headers - Headers to send json requests with.
 * @property idName - Name of the document id property.
 * @property modelConfiguration - Model configuration without entities and
 * default property definition.
 * @property models - Models to apply.
 * @property revisionName - Name of the document revision property.
 * @property services - Application services.
 * @property specialNames - Special property names.
 * @property typeName - Name of the document type property.
 * @property urlPrefix - Database server url with admin credentials.
 */
export interface LoadServiceContext {
    authorizationHeader: {Authorization: string}
    configuration: Configuration
    couchdb: CouchDB
    databaseHelperCode: string
    headers: Mapping
    idName: SpecialPropertyNames['id']
    modelConfiguration: CoreConfiguration['model']
    models: Models
    revisionName: SpecialPropertyNames['revision']
    services: Services
    specialNames: SpecialPropertyNames
    typeName: SpecialPropertyNames['type']
    urlPrefix: string
}
/**
 * Values the post-loading service parts act on.
 * @property changesRunnerSemaphore - Limits parallel change hook runs.
 * @property configuration - Plugin configuration.
 * @property couchdb - Plugin service.
 * @property pluginAPI - Plugin api to trigger hooks with.
 * @property resetNumberOfErrors - Resets the changes stream error counter.
 * @property specialNames - Special property names.
 * @property state - Application state.
 */
export interface PostLoadServiceContext {
    changesRunnerSemaphore: Semaphore
    configuration: CoreConfiguration
    couchdb: CouchDB
    pluginAPI: State['pluginAPI']
    resetNumberOfErrors: () => void
    specialNames: SpecialPropertyNames
    state: State
}
