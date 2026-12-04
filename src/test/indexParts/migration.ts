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
import type {Mapping} from 'clientnode'

import type {CouchDB} from '../../type'
import type {LoadServiceContext} from '../../indexParts/context'

import {
    afterEach, beforeEach, describe, expect, jest, test
} from '@jest/globals'
import {mkdir, mkdtemp, rm, writeFile} from 'fs/promises'
import {tmpdir} from 'os'
import {join} from 'path'

import {log} from '../../helper'
import {runAutoMigration} from '../../indexParts/migration'
// endregion
type PutMock = jest.Mock<(document: Mapping<unknown>) => Promise<unknown>>

describe('indexParts/migration', (): void => {
    let directoryPath = ''
    let put: PutMock
    let validateDocument: jest.Mock<
        (document: Mapping<unknown>, options: object) => Error | true
    >
    let warn: ReturnType<typeof jest.spyOn>
    let storedDocuments: Array<Mapping<unknown>>

    beforeEach(async (): Promise<void> => {
        jest.spyOn(log, 'info').mockImplementation(() => Promise.resolve())
        warn = jest.spyOn(log, 'warn')
            .mockImplementation(() => Promise.resolve())

        directoryPath =
            await mkdtemp(join(tmpdir(), 'couchdb-web-node-plugin-migration-'))
        put = jest.fn(() => Promise.resolve({ok: true}))
        validateDocument = jest.fn(() => true as const)
        storedDocuments = []
    })
    afterEach(async (): Promise<void> => {
        jest.restoreAllMocks()
        await rm(directoryPath, {force: true, recursive: true})
    })
    /**
     * Runs the auto migration against a mocked connection.
     * @param autoMigrationPath - Migration directory to use.
     * @param debug - Whether to include debug migrations.
     * @returns Promise resolving when finished.
     */
    const migrate = (
        autoMigrationPath: string = directoryPath, debug = false
    ): Promise<void> => runAutoMigration({
        configuration: {
            core: {encoding: 'utf-8'},
            couchdb: {
                debug,
                maximumRepresentationLength: 1000,
                maximumRepresentationTryLength: 1000,
                model: {
                    autoMigrationPath,
                    property: {name: {special: {
                        designDocumentNamePrefix: '_design/',
                        updateStrategy: '_updateStrategy'
                    }}}
                }
            }
        } as unknown as LoadServiceContext['configuration'],
        couchdb: {
            connection: {
                allDocs: () => Promise.resolve({rows: storedDocuments.map(
                    (document: Mapping<unknown>) => ({
                        doc: document, id: document._id
                    })
                )}),
                put
            },
            validateDocument
        } as unknown as CouchDB,
        idName: '_id',
        modelConfiguration: {} as LoadServiceContext['modelConfiguration'],
        models: {},
        revisionName: '_rev',
        services: {} as LoadServiceContext['services'],
        typeName: '-type'
    })
    /**
     * Writes given content into given file of the migration directory.
     * @param path - File path relative to the migration directory.
     * @param content - Content to write.
     * @returns Promise resolving when written.
     */
    const write = async (path: string, content: unknown): Promise<void> => {
        const filePath = join(directoryPath, path)
        await mkdir(join(filePath, '..'), {recursive: true})
        await writeFile(
            filePath,
            typeof content === 'string' ? content : JSON.stringify(content)
        )
    }

    test('without migration path', async (): Promise<void> => {
        await migrate('')

        expect(put).not.toHaveBeenCalled()
    })
    test('not existing migration directory', async (): Promise<void> => {
        await migrate(join(directoryPath, 'missing'))

        expect(put).not.toHaveBeenCalled()
    })
    test('includes documents', async (): Promise<void> => {
        await write('single.json', {'-type': 'Test', value: 1})
        await write('multiple.json', [
            {_id: 'a', '-type': 'Test'},
            {_id: 'b', '-type': 'Test'}
        ])
        await write('debug/ignored.json', {'-type': 'Test'})
        await write('deprecated/ignored.json', {'-type': 'Test'})

        await migrate()

        expect(put.mock.calls.map(([document]) => document)).toStrictEqual(
            expect.arrayContaining([
                // NOTE: Single documents are upserted by their file name.
                {_id: 'single', _rev: '0-upsert', '-type': 'Test', value: 1},
                {_id: 'a', '-type': 'Test'},
                {_id: 'b', '-type': 'Test'}
            ])
        )
        expect(put).toHaveBeenCalledTimes(3)
    })
    test('includes debug documents in debug mode', async (
    ): Promise<void> => {
        await write('debug/included.json', {'-type': 'Test'})

        await migrate(directoryPath, true)

        expect(put).toHaveBeenCalledWith(
            {_id: 'included', _rev: '0-upsert', '-type': 'Test'}
        )
    })
    test('reports invalid documents', async (): Promise<void> => {
        await write('invalid.json', '{invalid')

        await expect(migrate()).rejects.toThrow(/^Parsing document ".+"/)
    })
    test('ignores unchanged documents', async (): Promise<void> => {
        await write('unchanged.json', {'-type': 'Test'})
        await write('changed.json', {'-type': 'Test'})
        put.mockImplementation((document: Mapping<unknown>) =>
            document._id === 'unchanged' ?
                Promise.reject(Object.assign(
                    new Error('nothing changed'),
                    {forbidden: 'NoChange: nothing changed.'}
                )) :
                Promise.resolve({ok: true})
        )

        await expect(migrate()).resolves.toBeUndefined()
        expect(put).toHaveBeenCalledTimes(2)
    })
    test('reports failing document inclusions', async (): Promise<void> => {
        await write('failing.json', {'-type': 'Test'})
        put.mockImplementation(() => Promise.reject(new Error('failed')))

        await expect(migrate()).rejects
            .toThrow('Migrating document "failing" of type "Test" has failed')
    })
    test('migrates existing documents', async (): Promise<void> => {
        // NOTE: JSON files would be included as documents.
        await write(
            '1-rename.js',
            'module.exports = (document, scope) =>\n' +
            '    scope.typeName in document ?\n' +
            '        {...document, renamed: true} :\n' +
            '        null\n'
        )
        await write(
            '2-mark.js',
            'module.exports = (document) => ({...document, b: 2})\n'
        )
        storedDocuments = [
            {_id: '_design/x', language: 'javascript'},
            {_id: 'a', _rev: '1-a', '-type': 'Test'}
        ]

        await migrate()

        // NOTE: Design documents are left untouched.
        expect(put).toHaveBeenCalledTimes(1)
        const migrated = {
            _id: 'a',
            _rev: '1-a',
            '-type': 'Test',
            _updateStrategy: 'migrate',
            b: 2,
            renamed: true
        }
        expect(put).toHaveBeenCalledWith(migrated)
        expect(validateDocument).toHaveBeenCalledWith(
            migrated,
            {checkPublicModelType: true, oldDocument: storedDocuments[1]}
        )
    })
    test('reports failing migrators', async (): Promise<void> => {
        await write(
            'failing.js',
            'module.exports = () => {\n    throw new Error(\'failed\')\n}\n'
        )
        storedDocuments = [{_id: 'a', '-type': 'Test'}]

        await expect(migrate()).rejects
            .toThrow(/^Running migrater ".+failing\.js" in document/)
    })
    test('reports documents violating their schema', async (
    ): Promise<void> => {
        storedDocuments = [{_id: 'a', '-type': 'Test'}]
        validateDocument.mockImplementation(() =>
            ({forbidden: 'Invalid'}) as unknown as Error
        )

        await migrate()

        // NOTE: Not migratable documents are reported but replaced anyway.
        expect(warn).toHaveBeenCalledTimes(1)
        expect(put).toHaveBeenCalledTimes(1)

        validateDocument.mockImplementation(() => new Error('broken'))
        await expect(migrate()).rejects.toThrow('broken')
    })
    test('reports failing replacements', async (): Promise<void> => {
        storedDocuments = [{_id: 'a', '-type': 'Test'}]
        put.mockImplementation(() => Promise.reject(new Error('failed')))

        await expect(migrate()).rejects
            .toThrow('Replacing auto migrated document "a" has failed')
    })
})
