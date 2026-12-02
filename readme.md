<!-- !/usr/bin/env markdown
-*- coding: utf-8 -*-
region header
Copyright Torben Sickert (info["~at~"]tsickert.com) 16.12.2012

License
-------

This library written by Torben Sickert stands under a creative commons naming
4.0 international license.
See https://creativecommons.org/licenses/by/4.0/deed.de
endregion -->

<!--|deDE:Projektstatus-->
<!--|frFR:État du projet-->
Project status
--------------

[![npm](https://img.shields.io/npm/v/couchdb-web-node-plugin?color=%23d55e5d&label=npm%20package%20version&logoColor=%23d55e5d&style=for-the-badge)](https://www.npmjs.com/package/couchdb-web-node-plugin)
[![npm downloads](https://img.shields.io/npm/dy/couchdb-web-node-plugin.svg?style=for-the-badge)](https://www.npmjs.com/package/couchdb-web-node-plugin)

[![build](https://img.shields.io/github/actions/workflow/status/thaibault/couchdb-web-node-plugin/build.yaml?style=for-the-badge)](https://github.com/thaibault/couchdb-web-node-plugin/actions/workflows/build.yaml)
[![build push package](https://img.shields.io/github/actions/workflow/status/thaibault/couchdb-web-node-plugin/build-package-and-push.yaml?label=build%20push%20package&style=for-the-badge)](https://github.com/thaibault/couchdb-web-node-plugin/actions/workflows/build-package-and-push.yaml)

[![check types](https://img.shields.io/github/actions/workflow/status/thaibault/couchdb-web-node-plugin/check-types.yaml?label=check%20types&style=for-the-badge)](https://github.com/thaibault/couchdb-web-node-plugin/actions/workflows/check-types.yaml)
[![lint](https://img.shields.io/github/actions/workflow/status/thaibault/couchdb-web-node-plugin/lint.yaml?label=lint&style=for-the-badge)](https://github.com/thaibault/couchdb-web-node-plugin/actions/workflows/lint.yaml)
[![test](https://img.shields.io/github/actions/workflow/status/thaibault/couchdb-web-node-plugin/test-coverage-report.yaml?label=test&style=for-the-badge)](https://github.com/thaibault/couchdb-web-node-plugin/actions/workflows/test-coverage-report.yaml)

[![code coverage](https://img.shields.io/coverallsCoverage/github/thaibault/couchdb-web-node-plugin?label=code%20coverage&style=for-the-badge)](https://coveralls.io/github/thaibault/couchdb-web-node-plugin)

[![deploy web documentation](https://img.shields.io/github/actions/workflow/status/thaibault/couchdb-web-node-plugin/deploy-web-documentation.yaml?label=deploy%20web%20documentation&style=for-the-badge)](https://github.com/thaibault/couchdb-web-node-plugin/actions/workflows/deploy-web-documentation.yaml)
[![web documentation](https://img.shields.io/website-up-down-green-red/https/tsickert.com/couchdb-web-node-plugin.svg?label=web-documentation&style=for-the-badge)](https://tsickert.com/couchdb-web-node-plugin)

[![Open in GitHub Codespaces](https://img.shields.io/badge/Open_in-GitHub_Codespaces-24292f?style=for-the-badge&logo=github)](https://codespaces.new/thaibault/couchdb-web-node-plugin)

<!--|deDE:Einsatzmöglichkeiten-->
<!--|frFR:Cas d'utilisation-->
Use case
--------

This [web-node](https://tsickert.com/web-node) plugin runs a
[CouchDB](https://couchdb.apache.org) compatible database server and
connects your application via [PouchDB](https://pouchdb.com). You describe
your data model in the configuration. The plugin turns it into server side
validation, so every write is checked no matter which client sends it.
<!--deDE:
    Dieses [web-node](https://tsickert.com/web-node)-Plugin betreibt einen
    [CouchDB](https://couchdb.apache.org)-kompatiblen Datenbankserver und
    verbindet Ihre Anwendung über [PouchDB](https://pouchdb.com). Sie
    beschreiben Ihr Datenmodell in der Konfiguration. Das Plugin macht daraus
    eine serverseitige Validierung, sodass jeder Schreibzugriff geprüft wird,
    egal welcher Client ihn sendet.
-->
<!--frFR:
    Ce plugin [web-node](https://tsickert.com/web-node) exécute un serveur de
    base de données compatible [CouchDB](https://couchdb.apache.org) et y
    connecte votre application via [PouchDB](https://pouchdb.com). Vous
    décrivez votre modèle de données dans la configuration. Le plugin le
    transforme en validation côté serveur, de sorte que chaque écriture est
    vérifiée quel que soit le client qui l'envoie.
-->

Features included:
<!--deDE:Enthaltene Funktionen:-->
<!--frFR:Fonctionnalités incluses:-->

- Starts CouchDB, "pouchdb-server" or an in-process "express-pouchdb",
  whichever is available.<!--deDE:Startet CouchDB, "pouchdb-server" oder ein im Prozess laufendes "express-pouchdb", je nachdem, was verfügbar ist.--><!--frFR:Démarre CouchDB, "pouchdb-server" ou un "express-pouchdb" dans le processus, selon ce qui est disponible.-->
- Declarative model specification with types, constraints, defaults,
  computed values, inheritance and attachments.<!--deDE:Deklarative Modellspezifikation mit Typen, Einschränkungen, Standardwerten, berechneten Werten, Vererbung und Anhängen.--><!--frFR:Spécification déclarative des modèles avec types, contraintes, valeurs par défaut, valeurs calculées, héritage et pièces jointes.-->
- Role based read and write permissions per model and property.<!--deDE:Rollenbasierte Lese- und Schreibrechte pro Modell und Eigenschaft.--><!--frFR:Droits de lecture et d'écriture basés sur les rôles par modèle et par propriété.-->
- Automatic setup of admin, users, security settings and indexes.<!--deDE:Automatische Einrichtung von Administrator, Benutzern, Sicherheitseinstellungen und Indizes.--><!--frFR:Configuration automatique de l'administrateur, des utilisateurs, des paramètres de sécurité et des index.-->
- Foreign keys between documents and materialized views.<!--deDE:Fremdschlüssel zwischen Dokumenten und materialisierte Sichten.--><!--frFR:Clés étrangères entre documents et vues matérialisées.-->
- Migration of existing documents when the model changes.<!--deDE:Migration bestehender Dokumente bei Modelländerungen.--><!--frFR:Migration des documents existants lorsque le modèle change.-->
- Changes stream with hooks and automatic restart on failures.<!--deDE:Änderungsstrom mit Hooks und automatischem Neustart bei Fehlern.--><!--frFR:Flux de modifications avec hooks et redémarrage automatique en cas d'erreur.-->

<div class="wd-table-of-contents">
    <h2 id="content">Content<!--deDE:Inhalt--><!--frFR:Contenu--></h2>
    <!--wd-table-of-contents-->
</div>

Installation
------------

Install the plugin next to web-node. web-node discovers every installed
package whose name ends with "-web-node-plugin" automatically:
<!--deDE:
    Installieren Sie das Plugin neben web-node. web-node erkennt jedes
    installierte Paket, dessen Name auf "-web-node-plugin" endet,
    automatisch:
-->
<!--frFR:
    Installez le plugin à côté de web-node. web-node détecte automatiquement
    chaque paquet installé dont le nom se termine par "-web-node-plugin":
-->

```bash
yarn add web-node couchdb-web-node-plugin
```

You also need one database server. The plugin uses the first one it finds in
this order:
<!--deDE:
    Zusätzlich benötigen Sie einen Datenbankserver. Das Plugin verwendet den
    ersten, den es in dieser Reihenfolge findet:
-->
<!--frFR:
    Il vous faut également un serveur de base de données. Le plugin utilise
    le premier qu'il trouve dans cet ordre:
-->

1. CouchDB installed on the system at "/usr/lib/couchdb/bin/couchdb".<!--deDE:Auf dem System installiertes CouchDB unter "/usr/lib/couchdb/bin/couchdb".--><!--frFR:CouchDB installé sur le système dans "/usr/lib/couchdb/bin/couchdb".-->
2. "pouchdb-server" installed as dependency.<!--deDE:Als Abhängigkeit installiertes "pouchdb-server".--><!--frFR:"pouchdb-server" installé comme dépendance.-->
3. "express" and "express-pouchdb" installed as dependencies, running inside
   your application process.<!--deDE:Als Abhängigkeiten installierte "express" und "express-pouchdb", die im Prozess Ihrer Anwendung laufen.--><!--frFR:"express" et "express-pouchdb" installés comme dépendances, exécutés dans le processus de votre application.-->

```bash
yarn add pouchdb-server
# or
yarn add express express-pouchdb
```

<!--|deDE:Konfiguration-->
<!--|frFR:Configuration-->
Configuration
-------------

All options live below "webNode.couchdb" in your application's
"package.json". The most important ones:
<!--deDE:
    Alle Optionen liegen unterhalb von "webNode.couchdb" in der
    "package.json" Ihrer Anwendung. Die wichtigsten:
-->
<!--frFR:
    Toutes les options se trouvent sous "webNode.couchdb" dans le
    "package.json" de votre application. Les plus importantes:
-->

```JSON
{
    "webNode": {
        "couchdb": {
            "admin": {"name": "admin", "password": "change-me"},
            "databaseName": "main",
            "path": "database",
            "runner": {"host": "127.0.0.1", "port": 5984},
            "users": [
                {"name": "editor", "password": "secret", "roles": ["editor"]}
            ]
        }
    }
}
```

- "admin": Database administrator, created if missing. Defaults to "admin"
  with password "admin", so change it for anything public.<!--deDE:"admin": Datenbankadministrator, wird angelegt, falls er fehlt. Standardmäßig "admin" mit Passwort "admin", ändern Sie dies daher für alles Öffentliche.--><!--frFR:"admin": Administrateur de la base de données, créé s'il manque. Par défaut "admin" avec le mot de passe "admin", changez-le donc pour tout usage public.-->
- "users": Additional users with their roles, created if missing.<!--deDE:"users": Zusätzliche Benutzer mit ihren Rollen, werden angelegt, falls sie fehlen.--><!--frFR:"users": Utilisateurs supplémentaires avec leurs rôles, créés s'ils manquent.-->
- "databaseName": Name of the application database. Defaults to "main".<!--deDE:"databaseName": Name der Anwendungsdatenbank. Standardmäßig "main".--><!--frFR:"databaseName": Nom de la base de données de l'application. Par défaut "main".-->
- "path": Directory holding the database files. Defaults to "database".<!--deDE:"path": Verzeichnis mit den Datenbankdateien. Standardmäßig "database".--><!--frFR:"path": Répertoire contenant les fichiers de la base de données. Par défaut "database".-->
- "runner.host" and "runner.port": Address of the database server. Default to
  "0.0.0.0" and "5984".<!--deDE:"runner.host" und "runner.port": Adresse des Datenbankservers. Standardmäßig "0.0.0.0" und "5984".--><!--frFR:"runner.host" et "runner.port": Adresse du serveur de base de données. Par défaut "0.0.0.0" et "5984".-->
- "security": Admin and member roles per database.<!--deDE:"security": Administrator- und Mitgliedsrollen pro Datenbank.--><!--frFR:"security": Rôles d'administrateur et de membre par base de données.-->
- "model": The data model, see below.<!--deDE:"model": Das Datenmodell, siehe unten.--><!--frFR:"model": Le modèle de données, voir ci-dessous.-->

<!--|deDE:Datenmodell-->
<!--|frFR:Modèle de données-->
Data model
----------

Models live below "model.entities". Public model names start with an upper
case letter, names starting with "_" are abstract models to inherit from.
Every model inherits from "_base", which adds the type property "-type". A
document's "-type" selects the model it is validated against:
<!--deDE:
    Modelle liegen unterhalb von "model.entities". Öffentliche Modellnamen
    beginnen mit einem Großbuchstaben, Namen mit "_" sind abstrakte Modelle
    zum Erben. Jedes Modell erbt von "_base", das die Typ-Eigenschaft "-type"
    hinzufügt. Das "-type" eines Dokuments bestimmt, gegen welches Modell es
    validiert wird:
-->
<!--frFR:
    Les modèles se trouvent sous "model.entities". Les noms de modèles
    publics commencent par une majuscule, les noms commençant par "_" sont des
    modèles abstraits dont on peut hériter. Chaque modèle hérite de "_base",
    qui ajoute la propriété de type "-type". Le "-type" d'un document
    détermine le modèle utilisé pour sa validation:
-->

```JSON
{
    "webNode": {
        "couchdb": {
            "model": {
                "entities": {
                    "Author": {
                        "_extends": "_timeTrackable",
                        "_roles": {"read": ["editor", "reader"], "write": ["editor"]},
                        "name": {
                            "maximumLength": 100,
                            "minimumLength": 1,
                            "nullable": false
                        }
                    },
                    "Book": {
                        "author": {"type": "foreignKey:Author"},
                        "genre": {"selection": ["novel", "poetry"]},
                        "pages": {"minimum": 1, "type": "integer"},
                        "title": {"index": true, "nullable": false}
                    }
                }
            }
        }
    }
}
```

```JavaScript
await services.couchdb.connection.put({
    _id: 'dune',
    '-type': 'Book',
    title: 'Dune',
    pages: 412
})
```

Frequently used property options:
<!--deDE:Häufig verwendete Eigenschaftsoptionen:-->
<!--frFR:Options de propriété fréquemment utilisées:-->

- "type": "string" (default), "number", "integer", "boolean", "DateTime",
  another model name or "foreignKey:&lt;Model&gt;".<!--deDE:"type": "string" (Standard), "number", "integer", "boolean", "DateTime", ein anderer Modellname oder "foreignKey:&lt;Model&gt;".--><!--frFR:"type": "string" (par défaut), "number", "integer", "boolean", "DateTime", un autre nom de modèle ou "foreignKey:&lt;Model&gt;".-->
- "nullable", "mutable", "writable", "default": Presence and mutability.<!--deDE:"nullable", "mutable", "writable", "default": Vorhandensein und Veränderbarkeit.--><!--frFR:"nullable", "mutable", "writable", "default": Présence et mutabilité.-->
- "minimum", "maximum", "minimumLength", "maximumLength", "pattern",
  "selection": Value constraints.<!--deDE:"minimum", "maximum", "minimumLength", "maximumLength", "pattern", "selection": Werteinschränkungen.--><!--frFR:"minimum", "maximum", "minimumLength", "maximumLength", "pattern", "selection": Contraintes de valeur.-->
- "constraintExpression", "createExpression", "updateExpression": JavaScript
  expressions to validate or compute values.<!--deDE:"constraintExpression", "createExpression", "updateExpression": JavaScript-Ausdrücke zum Validieren oder Berechnen von Werten.--><!--frFR:"constraintExpression", "createExpression", "updateExpression": Expressions JavaScript pour valider ou calculer des valeurs.-->
- "roles": Read and write permissions for a single property, see
  "Permissions" below.<!--deDE:"roles": Lese- und Schreibrechte für eine einzelne Eigenschaft, siehe "Berechtigungen" unten.--><!--frFR:"roles": Droits de lecture et d'écriture pour une seule propriété, voir "Autorisations" ci-dessous.-->
- "index": Every property of a public model holding a single value gets a
  database index by default. "false" excludes a property, "true" forces an
  index, e.g. for arrays.<!--deDE:"index": Jede Eigenschaft eines öffentlichen Modells mit einem einzelnen Wert erhält standardmäßig einen Datenbankindex. "false" schließt eine Eigenschaft aus, "true" erzwingt einen Index, z. B. für Arrays.--><!--frFR:"index": Chaque propriété d'un modèle public contenant une seule valeur reçoit par défaut un index de base de données. "false" exclut une propriété, "true" force un index, par exemple pour les tableaux.-->

The predefined abstract models can be extended via "_extends":
<!--deDE:
    Die vordefinierten abstrakten Modelle lassen sich über "_extends"
    erweitern:
-->
<!--frFR:Les modèles abstraits prédéfinis peuvent être étendus via "_extends":-->

- "_timeTrackable": Creation and update time.<!--deDE:"_timeTrackable": Erstellungs- und Änderungszeit.--><!--frFR:"_timeTrackable": Dates de création et de modification.-->
- "_userTrackable": Last editing user.<!--deDE:"_userTrackable": Letzter bearbeitender Benutzer.--><!--frFR:"_userTrackable": Dernier utilisateur ayant modifié.-->
- "_interval": "start" and "end" time, "start" must not be after "end".<!--deDE:"_interval": Start- und Endzeit ("start" und "end"), "start" darf nicht nach "end" liegen.--><!--frFR:"_interval": Heures de début et de fin ("start" et "end"), "start" ne doit pas être après "end".-->
- "_location": "latitude" and "longitude".<!--deDE:"_location": Breiten- und Längengrad ("latitude" und "longitude").--><!--frFR:"_location": Latitude et longitude ("latitude" et "longitude").-->
- "_stringMapping": Object with arbitrary keys and string values.<!--deDE:"_stringMapping": Objekt mit beliebigen Schlüsseln und String-Werten.--><!--frFR:"_stringMapping": Objet avec des clés arbitraires et des valeurs de type chaîne.-->
- "_expressionMapping": Like "_stringMapping", but every value has to be a
  valid template string.<!--deDE:"_expressionMapping": Wie "_stringMapping", aber jeder Wert muss ein gültiger Template-String sein.--><!--frFR:"_expressionMapping": Comme "_stringMapping", mais chaque valeur doit être une chaîne de modèle valide.-->
- "_materializedView": Base for materialized view documents, see below.<!--deDE:"_materializedView": Basis für Dokumente materialisierter Sichten, siehe unten.--><!--frFR:"_materializedView": Base des documents de vues matérialisées, voir ci-dessous.-->

On startup, the plugin processes the folder "migration". Every JSON file is
written to the database, e.g. to provide initial documents. A file holding a
single document without "_id" uses its file name as id. Every JavaScript file
is run as a migration script. Subfolders named "debug" or "deprecated" are
skipped unless "debug" is enabled.
<!--deDE:
    Beim Start verarbeitet das Plugin den Ordner "migration". Jede JSON-Datei
    wird in die Datenbank geschrieben, z. B. um initiale Dokumente
    bereitzustellen. Eine Datei mit einem einzelnen Dokument ohne "_id"
    verwendet ihren Dateinamen als ID. Jede JavaScript-Datei wird als
    Migrationsskript ausgeführt. Unterordner mit dem Namen "debug" oder
    "deprecated" werden übersprungen, sofern "debug" nicht aktiviert ist.
-->
<!--frFR:
    Au démarrage, le plugin traite le dossier "migration". Chaque fichier
    JSON est écrit dans la base de données, par exemple pour fournir des
    documents initiaux. Un fichier contenant un seul document sans "_id"
    utilise son nom de fichier comme identifiant. Chaque fichier JavaScript
    est exécuté comme script de migration. Les sous-dossiers nommés "debug"
    ou "deprecated" sont ignorés, sauf si "debug" est activé.
-->

<!--|deDE:Berechtigungen-->
<!--|frFR:Autorisations-->
### Permissions

"_roles" on a model and "roles" on a property either list roles for read and
write at once (a string or an array) or separately via "read" and "write".
"_admin" may always write, "_admin", "readonlyadmin" and "readonlymember"
may always read ("readonlymember" except design documents). A model without
"_roles" (neither its own nor inherited) is restricted to these roles.
<!--deDE:
    "_roles" an einem Modell und "roles" an einer Eigenschaft listen Rollen
    entweder gemeinsam für Lesen und Schreiben (ein String oder ein Array)
    oder getrennt über "read" und "write" auf. "_admin" darf immer
    schreiben, "_admin", "readonlyadmin" und "readonlymember" dürfen immer
    lesen ("readonlymember" außer Design-Dokumente). Ein Modell ohne
    "_roles" (weder eigene noch geerbte) ist auf diese Rollen beschränkt.
-->
<!--frFR:
    "_roles" sur un modèle et "roles" sur une propriété listent les rôles
    soit ensemble pour la lecture et l'écriture (une chaîne ou un tableau),
    soit séparément via "read" et "write". "_admin" peut toujours écrire,
    "_admin", "readonlyadmin" et "readonlymember" peuvent toujours lire
    ("readonlymember" sauf les documents de conception). Un modèle sans
    "_roles" (ni propres ni hérités) est réservé à ces rôles.
-->

Every property present in a document is authorized on its own. A property
with "roles" is checked against these roles only, they replace the model's
"_roles" for this property instead of adding to them. Every property without
"roles" falls back to the model's "_roles". There is no separate check
whether a user may access the model as a whole, but a single unauthorized
property rejects the whole operation. Nested typed objects use their own
model's "_roles" or, if missing, the roles of the property holding them.
Attachments use the "roles" of the matching file definition and fall back to
"_roles" as well. Property roles only take effect if the model (or one it
inherits from, like "_base") defines "_roles".
<!--deDE:
    Jede in einem Dokument vorhandene Eigenschaft wird einzeln autorisiert.
    Eine Eigenschaft mit "roles" wird nur gegen diese Rollen geprüft, sie
    ersetzen die "_roles" des Modells für diese Eigenschaft, statt sie zu
    ergänzen. Jede Eigenschaft ohne "roles" fällt auf die "_roles" des
    Modells zurück. Es gibt keine separate Prüfung, ob ein Benutzer auf das
    Modell als Ganzes zugreifen darf, aber eine einzige nicht autorisierte
    Eigenschaft weist die gesamte Operation ab. Verschachtelte typisierte
    Objekte verwenden die "_roles" ihres eigenen Modells oder, falls nicht
    vorhanden, die Rollen der Eigenschaft, die sie enthält. Anhänge verwenden
    die "roles" der passenden Dateidefinition und fallen ebenfalls auf
    "_roles" zurück. Eigenschaftsrollen greifen nur, wenn das Modell (oder
    eines, von dem es erbt, wie "_base") "_roles" definiert.
-->
<!--frFR:
    Chaque propriété présente dans un document est autorisée
    individuellement. Une propriété avec "roles" est vérifiée uniquement
    par rapport à ces rôles, ils remplacent les "_roles" du modèle pour
    cette propriété au lieu de s'y ajouter. Chaque propriété sans "roles" se
    rabat sur les "_roles" du modèle. Il n'y a pas de vérification séparée
    indiquant si un utilisateur peut accéder au modèle dans son ensemble,
    mais une seule propriété non autorisée rejette toute l'opération. Les
    objets typés imbriqués utilisent les "_roles" de leur propre modèle ou, à
    défaut, les rôles de la propriété qui les contient. Les pièces jointes
    utilisent les "roles" de la définition de fichier correspondante et se
    rabattent également sur "_roles". Les rôles de propriété ne s'appliquent
    que si le modèle (ou un modèle dont il hérite, comme "_base") définit
    "_roles".
-->

The whole document is checked, not only changed properties, and every
document contains "_id", "-type" and usually "_rev". These fall back to
"_roles" as well, so in practice a user needs the model's roles anyway. To
grant a property to roles without model access, add them to the special
properties and to every other property present in the document, too.
<!--deDE:
    Geprüft wird das gesamte Dokument, nicht nur geänderte Eigenschaften, und
    jedes Dokument enthält "_id", "-type" und meist "_rev". Diese fallen
    ebenfalls auf "_roles" zurück, daher braucht ein Benutzer in der Praxis
    ohnehin die Rollen des Modells. Um eine Eigenschaft für Rollen ohne
    Modellzugriff freizugeben, müssen sie auch den Spezialeigenschaften und
    allen anderen im Dokument vorhandenen Eigenschaften hinzugefügt werden.
-->
<!--frFR:
    C'est le document entier qui est vérifié, pas seulement les propriétés
    modifiées, et chaque document contient "_id", "-type" et généralement
    "_rev". Celles-ci se rabattent aussi sur "_roles", donc en pratique un
    utilisateur a de toute façon besoin des rôles du modèle. Pour accorder
    une propriété à des rôles sans accès au modèle, il faut les ajouter
    aussi aux propriétés spéciales et à toutes les autres propriétés
    présentes dans le document.
-->

Writes are authorized by every database server. Read permissions are only
enforced by the in-process "express-pouchdb" server. It authorizes single
documents, attachments and the results of "_all_docs", "_changes" and
"_find" per whole document, single properties are not filtered out. With
CouchDB or "pouchdb-server", reads are only limited by the database's
"security" settings.
<!--deDE:
    Schreibzugriffe werden von jedem Datenbankserver autorisiert.
    Leserechte setzt nur der im Prozess laufende "express-pouchdb"-Server
    durch. Er autorisiert einzelne Dokumente, Anhänge und die Ergebnisse von
    "_all_docs", "_changes" und "_find" pro gesamtem Dokument, einzelne
    Eigenschaften werden nicht herausgefiltert. Mit CouchDB oder
    "pouchdb-server" sind Lesezugriffe nur durch die "security"-Einstellungen
    der Datenbank beschränkt.
-->
<!--frFR:
    Les écritures sont autorisées par chaque serveur de base de données. Les
    droits de lecture ne sont appliqués que par le serveur "express-pouchdb"
    exécuté dans le processus. Il autorise les documents individuels, les
    pièces jointes et les résultats de "_all_docs", "_changes" et "_find"
    par document entier, les propriétés individuelles ne sont pas filtrées.
    Avec CouchDB ou "pouchdb-server", les lectures ne sont limitées que par
    les paramètres "security" de la base de données.
-->

```JSON
{
    "Author": {
        "_roles": {"read": ["editor", "reader"], "write": ["editor"]},
        "salary": {"roles": ["accountant"], "type": "number"}
    }
}
```

Here "editor" and "reader" lose access to every author document containing
"salary". A user owning only "accountant" still can't access any author
document, since "_id" and "-type" require "editor" or "reader". A user owning
"editor" and "accountant" may write author documents including "salary".
<!--deDE:
    Hier verlieren "editor" und "reader" den Zugriff auf jedes
    Autoren-Dokument, das "salary" enthält. Ein Benutzer, der nur
    "accountant" besitzt, kann trotzdem auf kein Autoren-Dokument zugreifen,
    da "_id" und "-type" "editor" oder "reader" erfordern. Ein Benutzer mit
    "editor" und "accountant" darf Autoren-Dokumente inklusive "salary"
    schreiben.
-->
<!--frFR:
    Ici "editor" et "reader" perdent l'accès à tout document d'auteur
    contenant "salary". Un utilisateur ne possédant que "accountant" ne peut
    toujours accéder à aucun document d'auteur, car "_id" et "-type"
    exigent "editor" ou "reader". Un utilisateur possédant "editor" et
    "accountant" peut écrire des documents d'auteur incluant "salary".
-->

<!--|deDE:Fremdschlüsselverwaltung-->
<!--|frFR:Gestion des clés étrangères-->
Foreign key management
----------------------

A property of type "foreignKey:&lt;Model&gt;" (or an array of them) holds
the id of a document of the given model. Writes only check that the value
has the type of the referenced model's id, not that the referenced document
exists. Instead, the plugin removes references to documents which don't
exist (anymore). It sets a single reference to "null" and removes the id from
an array of references.
<!--deDE:
    Eine Eigenschaft vom Typ "foreignKey:&lt;Model&gt;" (oder ein Array davon)
    enthält die ID eines Dokuments des angegebenen Modells. Beim Schreiben
    wird nur geprüft, ob der Wert den Typ der ID des referenzierten Modells
    hat, nicht ob das referenzierte Dokument existiert. Stattdessen entfernt
    das Plugin Referenzen auf Dokumente, die nicht (mehr) existieren. Eine
    einzelne Referenz wird auf "null" gesetzt, aus einem Array von Referenzen
    wird die ID entfernt.
-->
<!--frFR:
    Une propriété de type "foreignKey:&lt;Model&gt;" (ou un tableau de
    celles-ci) contient l'identifiant d'un document du modèle indiqué. Lors
    de l'écriture, seul le type de la valeur est vérifié par rapport à celui
    de l'identifiant du modèle référencé, pas l'existence du document
    référencé. À la place, le plugin supprime les références vers des
    documents qui n'existent pas (ou plus). Une référence simple est mise à
    "null", l'identifiant est retiré d'un tableau de références.
-->

<!--|deDE:Initialisierung-->
<!--|frFR:Initialisation-->
### Initialization

During application start the plugin determines from the model specification
which properties of which model are foreign keys, including nested ones. It
then checks every document holding references. Dangling references are
removed, all others are stored in an internal map from each referenced
document to the documents referencing it.
<!--deDE:
    Beim Start der Anwendung ermittelt das Plugin aus der
    Modellspezifikation, welche Eigenschaften welches Modells Fremdschlüssel
    sind, auch verschachtelte. Anschließend prüft es jedes Dokument mit
    Referenzen. Verwaiste Referenzen werden entfernt, alle anderen werden in
    einer internen Zuordnung von jedem referenzierten Dokument zu den
    Dokumenten, die es referenzieren, gespeichert.
-->
<!--frFR:
    Au démarrage de l'application, le plugin détermine à partir de la
    spécification du modèle quelles propriétés de quel modèle sont des clés
    étrangères, y compris les propriétés imbriquées. Il vérifie ensuite
    chaque document contenant des références. Les références orphelines sont
    supprimées, toutes les autres sont enregistrées dans une table interne
    associant chaque document référencé aux documents qui le référencent.
-->

<!--|deDE:Laufzeit-->
<!--|frFR:Exécution-->
### Runtime

Two changes streams keep the references consistent afterwards:
<!--deDE:Danach halten zwei Änderungsströme die Referenzen konsistent:-->
<!--frFR:Ensuite, deux flux de modifications maintiennent les références cohérentes:-->

- When a referencing document is created, updated or deleted, the internal
  map is updated accordingly.<!--deDE:Wird ein referenzierendes Dokument angelegt, aktualisiert oder gelöscht, wird die interne Zuordnung entsprechend aktualisiert.--><!--frFR:Lorsqu'un document référençant est créé, mis à jour ou supprimé, la table interne est mise à jour en conséquence.-->
- When a referenced document is deleted, the references to it are removed
  from all referencing documents.<!--deDE:Wird ein referenziertes Dokument gelöscht, werden die Referenzen darauf aus allen referenzierenden Dokumenten entfernt.--><!--frFR:Lorsqu'un document référencé est supprimé, les références vers celui-ci sont retirées de tous les documents référençants.-->

A reference to a document that doesn't exist, written while the application
runs, stays until the next start.
<!--deDE:
    Eine Referenz auf ein nicht existierendes Dokument, die während der
    Laufzeit geschrieben wird, bleibt bis zum nächsten Start bestehen.
-->
<!--frFR:
    Une référence vers un document inexistant, écrite pendant l'exécution de
    l'application, subsiste jusqu'au prochain démarrage.
-->

<!--|deDE:Materialisierte Sichten-->
<!--|frFR:Vues matérialisées-->
Materialized views
------------------

"materializedViews" maps the id of a view document to its properties. Each
property has a Mango "query". On startup the plugin runs every query and
writes the view document with the view's name as "_id" and "-type". Each
property holds the found documents or, if given, the result of
"initialMapperExpression", which gets the found documents as "data". The
data model therefore needs a model with the view's name, e.g. extending
"_materializedView", which only grants access to the built-in roles.
<!--deDE:
    "materializedViews" ordnet der ID eines Sichtdokuments dessen
    Eigenschaften zu. Jede Eigenschaft hat eine Mango-Abfrage "query". Beim
    Start führt das Plugin jede Abfrage aus und schreibt das Sichtdokument
    mit dem Namen der Sicht als "_id" und "-type". Jede Eigenschaft enthält
    die gefundenen Dokumente oder, falls angegeben, das Ergebnis von
    "initialMapperExpression", das die gefundenen Dokumente als "data"
    erhält. Das Datenmodell benötigt daher ein Modell mit dem Namen der
    Sicht, z. B. als Erweiterung von "_materializedView", das nur den
    eingebauten Rollen Zugriff gewährt.
-->
<!--frFR:
    "materializedViews" associe l'identifiant d'un document de vue à ses
    propriétés. Chaque propriété possède une requête Mango "query". Au
    démarrage, le plugin exécute chaque requête et écrit le document de vue
    avec le nom de la vue comme "_id" et "-type". Chaque propriété contient
    les documents trouvés ou, si elle est indiquée, le résultat de
    "initialMapperExpression", qui reçoit les documents trouvés sous le nom
    "data". Le modèle de données a donc besoin d'un modèle portant le nom de
    la vue, par exemple en étendant "_materializedView", qui n'accorde
    l'accès qu'aux rôles intégrés.
-->

```JSON
{
    "webNode": {
        "couchdb": {
            "materializedViews": {
                "BookStatistic": {
                    "numberOfBooks": {
                        "initialMapperExpression": "data.length",
                        "query": {"fields": ["_id"], "selector": {"-type": "Book"}}
                    }
                }
            },
            "model": {
                "entities": {
                    "BookStatistic": {
                        "_extends": "_materializedView",
                        "numberOfBooks": {"type": "integer"}
                    }
                }
            }
        }
    }
}
```

Afterwards, every change matching one of the queries evaluates the
property's "updateExpression" if given. It gets the change's "id", "seq",
"deleted" and the changed "document" (only if the changes stream
"updateMaterializedViewsChangesStream" includes documents). A result other
than "undefined" is written as a partial update containing only this
property. Like every write it passes the model validation: the update
strategy "fillUp" takes over all other properties from the stored view
document, and the hooks of the view model run as usual. A property's own
"updateExpression" in the view model gets the result as "newValue" and the
stored value as "oldValue", returning "undefined" keeps "newValue".
<!--deDE:
    Danach wertet jede Änderung, die zu einer der Abfragen passt, den
    "updateExpression" der Eigenschaft aus, falls angegeben. Er erhält "id",
    "seq" und "deleted" der Änderung sowie das geänderte "document" (nur
    wenn der Änderungsstrom "updateMaterializedViewsChangesStream" Dokumente
    enthält). Ein Ergebnis ungleich "undefined" wird als Teilaktualisierung
    geschrieben, die nur diese Eigenschaft enthält. Wie jeder
    Schreibzugriff durchläuft sie die Modellvalidierung: Die
    Aktualisierungsstrategie "fillUp" übernimmt alle anderen Eigenschaften
    aus dem gespeicherten Sichtdokument, und die Hooks des Sichtmodells
    laufen wie gewohnt. Ein eigener "updateExpression" einer Eigenschaft im
    Sichtmodell erhält das Ergebnis als "newValue" und den gespeicherten
    Wert als "oldValue", die Rückgabe von "undefined" behält "newValue" bei.
-->
<!--frFR:
    Ensuite, chaque modification correspondant à l'une des requêtes évalue
    le "updateExpression" de la propriété s'il est indiqué. Il reçoit "id",
    "seq" et "deleted" de la modification ainsi que le "document" modifié
    (uniquement si le flux de modifications
    "updateMaterializedViewsChangesStream" inclut les documents). Un
    résultat différent de "undefined" est écrit comme mise à jour partielle
    ne contenant que cette propriété. Comme toute écriture, elle passe par
    la validation du modèle: la stratégie de mise à jour "fillUp" reprend
    toutes les autres propriétés du document de vue enregistré, et les hooks
    du modèle de vue s'exécutent normalement. Un "updateExpression" propre à
    une propriété du modèle de vue reçoit le résultat comme "newValue" et la
    valeur enregistrée comme "oldValue", retourner "undefined" conserve
    "newValue".
-->

The view's "updateExpression" has no access to the stored view document.
Values depending on their previous state, like a counter, therefore combine
both expressions: the view's expression reports what happened and the
model's expression computes the new value. Counting books including
creations and deletions afterwards:
<!--deDE:
    Der "updateExpression" der Sicht hat keinen Zugriff auf das gespeicherte
    Sichtdokument. Werte, die von ihrem vorherigen Zustand abhängen, wie ein
    Zähler, kombinieren daher beide Ausdrücke: Der Ausdruck der Sicht meldet,
    was passiert ist, und der Ausdruck des Modells berechnet den neuen Wert.
    Bücher zählen, einschließlich späterer Neuanlagen und Löschungen:
-->
<!--frFR:
    Le "updateExpression" de la vue n'a pas accès au document de vue
    enregistré. Les valeurs dépendant de leur état précédent, comme un
    compteur, combinent donc les deux expressions: l'expression de la vue
    signale ce qui s'est passé et l'expression du modèle calcule la nouvelle
    valeur. Compter les livres, y compris les créations et suppressions
    ultérieures:
-->

```JSON
{
    "webNode": {
        "couchdb": {
            "materializedViews": {
                "BookStatistic": {
                    "numberOfBooks": {
                        "initialMapperExpression": "data.length",
                        "query": {"fields": ["_id"], "selector": {"-type": "Book"}},
                        "updateExpression": "deleted ? 'deleted' : document._rev.startsWith('1-') ? 'created' : undefined"
                    }
                }
            },
            "model": {
                "entities": {
                    "BookStatistic": {
                        "_extends": "_materializedView",
                        "numberOfBooks": {
                            "minimum": 0,
                            "type": "integer",
                            "updateExpression": "newValue === 'created' ? oldValue + 1 : newValue === 'deleted' ? Math.max(oldValue - 1, 0) : undefined"
                        }
                    }
                }
            },
            "updateMaterializedViewsChangesStream": {"include_docs": true}
        }
    }
}
```

<!--|deDE:Hooks und Dienste-->
<!--|frFR:Hooks et services-->
Hooks and services
------------------

- "services.couchdb.connection": PouchDB connection to the application
  database.<!--deDE:"services.couchdb.connection": PouchDB-Verbindung zur Anwendungsdatenbank.--><!--frFR:"services.couchdb.connection": Connexion PouchDB à la base de données de l'application.-->
- "services.couchdb.validateDocument": Validates a document against the model
  without writing it.<!--deDE:"services.couchdb.validateDocument": Validiert ein Dokument gegen das Modell, ohne es zu schreiben.--><!--frFR:"services.couchdb.validateDocument": Valide un document par rapport au modèle sans l'écrire.-->
- "services.couchdb.reinitializeMaterializedViews": Rebuilds all
  materialized views from their queries.<!--deDE:"services.couchdb.reinitializeMaterializedViews": Baut alle materialisierten Sichten aus ihren Abfragen neu auf.--><!--frFR:"services.couchdb.reinitializeMaterializedViews": Reconstruit toutes les vues matérialisées à partir de leurs requêtes.-->
- "services.couchdb.server.restart": Restarts the database server.<!--deDE:"services.couchdb.server.restart": Startet den Datenbankserver neu.--><!--frFR:"services.couchdb.server.restart": Redémarre le serveur de base de données.-->
- "couchdbChange": Hook called for each change in the database.<!--deDE:"couchdbChange": Hook, der bei jeder Änderung in der Datenbank aufgerufen wird.--><!--frFR:"couchdbChange": Hook appelé à chaque modification dans la base de données.-->
- "couchdbInitializeChangesStream": Hook called after the changes stream was
  (re)initialized.<!--deDE:"couchdbInitializeChangesStream": Hook, der nach der (Neu-)Initialisierung des Änderungsstroms aufgerufen wird.--><!--frFR:"couchdbInitializeChangesStream": Hook appelé après la (ré)initialisation du flux de modifications.-->
- "restartCouchdb": Hook called after each database restart.<!--deDE:"restartCouchdb": Hook, der nach jedem Neustart der Datenbank aufgerufen wird.--><!--frFR:"restartCouchdb": Hook appelé après chaque redémarrage de la base de données.-->
- "initializeExpressPouchDB" and "onPouchDBFind": Hooks to extend the
  in-process "express-pouchdb" server.<!--deDE:"initializeExpressPouchDB" und "onPouchDBFind": Hooks zur Erweiterung des im Prozess laufenden "express-pouchdb"-Servers.--><!--frFR:"initializeExpressPouchDB" et "onPouchDBFind": Hooks permettant d'étendre le serveur "express-pouchdb" exécuté dans le processus.-->

<!--|deDE:Entwicklung-->
<!--|frFR:Développement-->
Development
-----------

```bash
yarn install
yarn build
yarn test
```
