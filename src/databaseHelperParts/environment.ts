// -*- coding: utf-8 -*-
/** @module databaseHelperParts/environment */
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

import {Logger} from 'clientnode'
// endregion
/*
    NOTE: Everything in here ends up in the "databaseHelper.cjs" bundle which
    is evaluated inside the couchdb javaScript environment. So only depend on
    code available there.
*/
/**
 * Logger shared by all database helper parts.
 */
export const log = new Logger({name: 'web-node.couchdb.database'})

export interface JSONEnvironment {
    serializeData: (value: unknown) => string
    parseJSON: (value: string) => unknown
    deepCopy: <Type>(data: Type) => Type
}
/**
 * Throws a database error object of given type.
 * @param message - Error message.
 * @param type - Error type.
 * @param additionalErrorData - Additional data to add to the error object.
 */
export const throwError = <DataType = Mapping<unknown>>(
    message: string,
    type = 'forbidden',
    additionalErrorData: Partial<DataType> = {}
): never => {
    /* eslint-disable no-throw-literal,@typescript-eslint/only-throw-error */
    throw {
        [type]: message,
        error: type,
        message,
        name: type,
        ...additionalErrorData
    }
    /* eslint-enable no-throw-literal,@typescript-eslint/only-throw-error */
}
/**
 * Determines json serializer and parser to use. Given ones are preferred,
 * otherwise the global "JSON" object is used if available.
 * @param toJSON - JSON stringifier.
 * @param fromJSON - JSON parser.
 * @returns An object containing serializer, parser and a json based deep copy
 * function. Throws a database error if no serializer or parser is available.
 */
export const determineJSONEnvironment = (
    toJSON?: (value: unknown) => string,
    fromJSON?: (value: string) => unknown
): JSONEnvironment => {
    let serializeData: (value: unknown) => string
    if (toJSON)
        serializeData = toJSON
    else if (
        typeof JSON !== 'undefined' &&
        Object.prototype.hasOwnProperty.call(JSON, 'stringify')
    )
        serializeData =
            (object: unknown): string => JSON.stringify(object, null, 4)
    else
        return throwError('Needed json serializer is not available.')

    let parseJSON: (value: string) => unknown
    if (fromJSON)
        parseJSON = fromJSON
    else if (
        typeof JSON !== 'undefined' &&
        Object.prototype.hasOwnProperty.call(JSON, 'parse')
    )
        parseJSON = (object: string): unknown => JSON.parse(object)
    else
        return throwError('Needed json parser is not available.')

    return {
        serializeData,
        parseJSON,
        /**
         * Deep copies given data via json serialization and parsing.
         * @param data - Data to copy.
         * @returns Copied data.
         */
        deepCopy: <Type>(data: Type): Type =>
            parseJSON(serializeData(data)) as Type
    }
}
