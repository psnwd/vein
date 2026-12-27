(function () {
  'use strict';

  var root = document.getElementById('vein-api-docs');
  if (!root) return;

  var openapiUrl = root.getAttribute('data-openapi') || '/openapi.json';
  var content = document.getElementById('vd-content');
  var nav = document.getElementById('vd-nav');
  var mobileNav = document.getElementById('vd-mobile-nav');
  var mobileSummary = document.getElementById('vd-mobile-summary');
  var search = document.getElementById('vd-search');
  var methodSelect = document.getElementById('vd-method');
  var expandBtn = document.getElementById('vd-expand');
  var collapseBtn = document.getElementById('vd-collapse');
  var countEl = document.getElementById('vd-count');
  var emptyEl = document.getElementById('vd-empty');
  var notesEl = document.getElementById('vd-notes');

  var endpoints = [];
  var sections = [];
  var navLinks = [];
  var byAnchor = {};
  var total = 0;
  var uid = 0;
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var METHOD_ORDER = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'trace'];
  var STATUS_TEXT = {
    200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 206: 'Partial Content',
    301: 'Moved Permanently', 302: 'Found', 304: 'Not Modified', 307: 'Temporary Redirect',
    308: 'Permanent Redirect', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden',
    404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict', 410: 'Gone',
    412: 'Precondition Failed', 413: 'Payload Too Large', 415: 'Unsupported Media Type',
    422: 'Unprocessable Entity', 429: 'Too Many Requests', 500: 'Internal Server Error',
    502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout'
  };

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function deref(spec, obj, depth) {
    var current = obj;
    var seen = {};
    var d = depth || 0;
    while (current && typeof current === 'object' && typeof current.$ref === 'string' && d < 12) {
      var ref = current.$ref;
      if (ref.indexOf('#/') !== 0 || seen[ref]) break;
      seen[ref] = true;
      var parts = ref.substring(2).split('/');
      var target = spec;
      for (var i = 0; i < parts.length; i++) {
        if (!target || typeof target !== 'object') { target = null; break; }
        var part = parts[i].replace(/~1/g, '/').replace(/~0/g, '~');
        target = target[part];
      }
      if (!target) break;
      current = target;
      d += 1;
    }
    return current || {};
  }

  function schemaName(schema) {
    if (!schema || typeof schema !== 'object' || typeof schema.$ref !== 'string') return '';
    var ref = schema.$ref;
    if (ref.indexOf('#/components/schemas/') !== 0) return '';
    return ref.substring('#/components/schemas/'.length);
  }

  function effectiveSchema(spec, schema, depth) {
    var d = depth || 0;
    if (d > 8 || !schema || typeof schema !== 'object') return {};
    var base = deref(spec, schema);
    if (!base || typeof base !== 'object') return {};
    var out = {};
    for (var k in base) {
      if (hasOwn(base, k)) out[k] = base[k];
    }
    if (Array.isArray(base.allOf)) {
      var props = hasOwn(base, 'properties') && base.properties ? base.properties : {};
      var mergedProps = {};
      var pn;
      for (pn in props) {
        if (hasOwn(props, pn)) mergedProps[pn] = props[pn];
      }
      var required = Array.isArray(base.required) ? base.required.slice() : [];
      for (var i = 0; i < base.allOf.length; i++) {
        var part = effectiveSchema(spec, base.allOf[i], d + 1);
        if (part.properties) {
          for (pn in part.properties) {
            if (hasOwn(part.properties, pn)) mergedProps[pn] = part.properties[pn];
          }
        }
        if (Array.isArray(part.required)) {
          for (var r = 0; r < part.required.length; r++) {
            if (required.indexOf(part.required[r]) === -1) required.push(part.required[r]);
          }
        }
        if (!out.type && part.type) out.type = part.type;
        if (!out.description && part.description) out.description = part.description;
      }
      if (Object.keys(mergedProps).length) {
        out.properties = mergedProps;
        if (!out.type) out.type = 'object';
      }
      if (required.length) out.required = required;
      delete out.allOf;
    }
    return out;
  }

  function typeLabel(spec, schema) {
    if (!schema || typeof schema !== 'object') return 'any';
    var refName = schemaName(schema);
    var base = effectiveSchema(spec, schema);
    if (base.type === 'array') {
      var itemType = typeLabel(spec, base.items || {});
      return 'array<' + itemType + '>';
    }
    if (refName) return refName;
    if (base.type) {
      return base.type + (base.format ? ' (' + base.format + ')' : '');
    }
    if (base.properties) return 'object';
    if (base.anyOf || base.oneOf) {
      var list = base.anyOf || base.oneOf;
      var parts = [];
      for (var i = 0; i < list.length; i++) parts.push(typeLabel(spec, list[i]));
      return parts.join(' | ');
    }
    return 'any';
  }

  function rulesText(schema) {
    var s = schema || {};
    var rules = [];
    if (s.format) rules.push('format: ' + s.format);
    if (Array.isArray(s.enum)) rules.push('enum: ' + s.enum.map(function (v) { return JSON.stringify(v); }).join(', '));
    if (s.minLength !== undefined) rules.push('minLength: ' + s.minLength);
    if (s.maxLength !== undefined) rules.push('maxLength: ' + s.maxLength);
    if (s.minimum !== undefined) rules.push('minimum: ' + s.minimum);
    if (s.maximum !== undefined) rules.push('maximum: ' + s.maximum);
    if (s.exclusiveMinimum !== undefined) rules.push('exclusiveMinimum: ' + s.exclusiveMinimum);
    if (s.exclusiveMaximum !== undefined) rules.push('exclusiveMaximum: ' + s.exclusiveMaximum);
    if (s.multipleOf !== undefined) rules.push('multipleOf: ' + s.multipleOf);
    if (s.pattern) rules.push('pattern: ' + s.pattern);
    if (s.minItems !== undefined) rules.push('minItems: ' + s.minItems);
    if (s.maxItems !== undefined) rules.push('maxItems: ' + s.maxItems);
    if (s.default !== undefined) rules.push('default: ' + JSON.stringify(s.default));
    if (s.example !== undefined) rules.push('example: ' + JSON.stringify(s.example));
    if (s.nullable === true) rules.push('nullable');
    if (s.readOnly === true) rules.push('readOnly');
    if (s.writeOnly === true) rules.push('writeOnly');
    return rules.join(', ');
  }

  function fieldsFromSchema(spec, schema) {
    var eff = effectiveSchema(spec, schema);
    var props = eff.properties || {};
    var required = Array.isArray(eff.required) ? eff.required : [];
    var rows = [];
    for (var name in props) {
      if (!hasOwn(props, name)) continue;
      var prop = props[name];
      var peff = effectiveSchema(spec, prop);
      rows.push({
        name: name,
        type: typeLabel(spec, prop),
        required: required.indexOf(name) !== -1,
        rules: rulesText(peff),
        description: peff.description || prop.description || ''
      });
    }
    return rows;
  }

  function sampleString(name, format) {
    var n = (name || '').toLowerCase();
    if (format === 'email') return 'user@example.com';
    if (format === 'uuid') return '00000000-0000-0000-0000-000000000000';
    if (format === 'date') return '2026-01-01';
    if (format === 'date-time') return '2026-01-01T00:00:00Z';
    if (format === 'uri' || format === 'url') return 'https://example.com';
    if (format === 'ipv4') return '203.0.113.10';
    if (n.indexOf('email') !== -1) return 'user@example.com';
    if (n.indexOf('password') !== -1) return 'secret-password';
    if (n === 'name' || n.indexOf('_name') !== -1 || n.indexOf('title') !== -1) return 'Example';
    if (n.indexOf('id') === n.length - 2 && n !== 'id') return 'abc123';
    if (n === 'id') return '1';
    if (n.indexOf('url') !== -1 || n.indexOf('uri') !== -1) return 'https://example.com';
    return 'example';
  }

  function sampleValue(spec, schema, name, depth, seen) {
    var d = depth || 0;
    if (d > 6 || !schema || typeof schema !== 'object') return 'example';
    var tracker = seen || {};
    var refName = schemaName(schema);
    if (refName) {
      if (tracker[refName]) return {};
      var nextTracker = {};
      for (var tracked in tracker) {
        if (hasOwn(tracker, tracked)) nextTracker[tracked] = true;
      }
      nextTracker[refName] = true;
      tracker = nextTracker;
    }
    var eff = effectiveSchema(spec, schema);
    if (hasOwn(eff, 'example')) return eff.example;
    if (hasOwn(eff, 'default')) return eff.default;
    if (Array.isArray(eff.enum) && eff.enum.length) return eff.enum[0];
    if (Array.isArray(eff.examples) && eff.examples.length) return eff.examples[0];
    if (Array.isArray(eff.oneOf) && eff.oneOf.length) return sampleValue(spec, eff.oneOf[0], name, d + 1, tracker);
    if (Array.isArray(eff.anyOf) && eff.anyOf.length) return sampleValue(spec, eff.anyOf[0], name, d + 1, tracker);
    var type = eff.type;
    if (!type && eff.properties) type = 'object';
    if (type === 'array') {
      var item = sampleValue(spec, eff.items || {}, name, d + 1, tracker);
      return [item];
    }
    if (type === 'object') {
      var obj = {};
      var props = eff.properties || {};
      for (var key in props) {
        if (hasOwn(props, key)) obj[key] = sampleValue(spec, props[key], key, d + 1, tracker);
      }
      if (!Object.keys(obj).length && eff.additionalProperties && typeof eff.additionalProperties === 'object') {
        obj.key = sampleValue(spec, eff.additionalProperties, 'key', d + 1, tracker);
      }
      return obj;
    }
    if (type === 'integer') {
      if (eff.minimum !== undefined) return Math.ceil(Number(eff.minimum));
      if (eff.maximum !== undefined && Number(eff.maximum) <= 0) return Math.floor(Number(eff.maximum));
      return 1;
    }
    if (type === 'number') {
      if (eff.minimum !== undefined) return Number(eff.minimum);
      return 1;
    }
    if (type === 'boolean') return true;
    if (type === 'string') return sampleString(name, eff.format);
    return 'example';
  }

  function pickContent(spec, contentObj) {
    if (!contentObj || typeof contentObj !== 'object') return null;
    var types = Object.keys(contentObj);
    if (!types.length) return null;
    var mt = types.indexOf('application/json') !== -1 ? 'application/json' : types[0];
    var media = deref(spec, contentObj[mt]);
    return {
      type: mt,
      schema: media && media.schema ? media.schema : null,
      example: media && hasOwn(media, 'example') ? media.example : undefined
    };
  }

  function mediaSample(spec, media) {
    if (!media) return undefined;
    if (media.example !== undefined) return media.example;
    if (media.schema) return sampleValue(spec, media.schema, 'body', 0, {});
    return undefined;
  }

  function requestBodyInfo(spec, op) {
    if (!op.requestBody) return null;
    var body = deref(spec, op.requestBody);
    if (!body || !body.content) return null;
    var picked = pickContent(spec, body.content);
    if (!picked) return null;
    picked.required = !!body.required;
    picked.description = body.description || '';
    return picked;
  }

  function responseInfo(spec, op) {
    var responses = op.responses || {};
    var keys = Object.keys(responses).sort();
    var rows = [];
    for (var i = 0; i < keys.length; i++) {
      var code = keys[i];
      var res = deref(spec, responses[code]);
      rows.push({ code: code, description: res.description || '', raw: res });
    }
    var success = null;
    for (var j = 0; j < rows.length; j++) {
      if (/^2\d\d$/.test(rows[j].code)) {
        success = rows[j];
        break;
      }
    }
    if (!success && rows.length) success = rows[0];
    var sample = null;
    if (success && success.raw && success.raw.content) {
      var media = pickContent(spec, success.raw.content);
      if (media) {
        var value = mediaSample(spec, media);
        if (value !== undefined) {
          sample = {
            code: success.code,
            description: success.description,
            media: media,
            value: value,
            fields: media.schema ? fieldsFromSchema(spec, media.schema) : [],
            schemaText: media.schema ? JSON.stringify(effectiveSchema(spec, media.schema), null, 2) : '',
            schemaName: media.schema ? (schemaName(media.schema) || '') : ''
          };
        }
      }
    }
    return { rows: rows, sample: sample };
  }

  function statusLabel(code, description) {
    var text = description || STATUS_TEXT[Number(code)] || '';
    return text ? code + ' ' + text : String(code);
  }

  function securityNames(spec, op) {
    var reqs = hasOwn(op, 'security') ? op.security : spec.security;
    if (!Array.isArray(reqs) || !reqs.length) return [];
    var first = reqs[0] || {};
    return Object.keys(first);
  }

  function securityHeaders(spec, op) {
    var names = securityNames(spec, op);
    var schemes = (spec.components && spec.components.securitySchemes) ? spec.components.securitySchemes : {};
    var headers = [];
    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      var scheme = schemes[name];
      if (!scheme) continue;
      if (scheme.type === 'apiKey') {
        headers.push([scheme.name || 'X-API-Key', '<apiKey>']);
      } else if (scheme.type === 'http') {
        var s = (scheme.scheme || 'bearer').toLowerCase();
        if (s === 'basic') headers.push(['Authorization', 'Basic <credentials>']);
        else if (s === 'bearer') headers.push(['Authorization', 'Bearer <token>']);
        else headers.push(['Authorization', s + ' <credentials>']);
      } else if (scheme.type === 'oauth2' || scheme.type === 'openIdConnect') {
        headers.push(['Authorization', 'Bearer <token>']);
      }
    }
    return headers;
  }

  function collectParams(spec, pathItem, op) {
    var out = [];
    var index = {};
    var sources = [];
    if (pathItem && Array.isArray(pathItem.parameters)) sources.push(pathItem.parameters);
    if (op && Array.isArray(op.parameters)) sources.push(op.parameters);
    for (var s = 0; s < sources.length; s++) {
      for (var i = 0; i < sources[s].length; i++) {
        var p = deref(spec, sources[s][i]);
        if (!p || !p.name || !p.in) continue;
        var key = p.in + ':' + p.name;
        var schema = p.schema || (p.content ? pickContent(spec, p.content) : null);
        if (schema && schema.schema) schema = schema.schema;
        var entry = {
          name: p.name,
          location: p.in,
          required: p.in === 'path' ? true : !!p.required,
          description: p.description || '',
          schema: schema || {},
          sample: schema ? sampleValue(spec, schema, p.name, 0, {}) : 'example'
        };
        if (hasOwn(index, key)) out[index[key]] = entry;
        else {
          index[key] = out.length;
          out.push(entry);
        }
      }
    }
    return out;
  }

  function paramValue(param) {
    var v = param.sample;
    if (v === undefined || v === null || v === '') return param.location === 'path' ? '1' : '';
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  }

  function buildUrl(spec, path, params) {
    var urlPath = path.replace(/\{([^}]+)\}/g, function (match, name) {
      for (var i = 0; i < params.length; i++) {
        if (params[i].location === 'path' && params[i].name === name) {
          return encodeURIComponent(paramValue(params[i]));
        }
      }
      return '1';
    });
    var query = [];
    for (var i = 0; i < params.length; i++) {
      if (params[i].location === 'query') {
        var v = paramValue(params[i]);
        if (v !== '') query.push(encodeURIComponent(params[i].name) + '=' + encodeURIComponent(v));
      }
    }
    var base = '';
    if (Array.isArray(spec.servers) && spec.servers.length && spec.servers[0] && spec.servers[0].url) {
      base = String(spec.servers[0].url);
    }
    if (!base) base = (window.location && window.location.origin) ? window.location.origin : 'http://localhost:8080';
    if (base.charAt(0) === '/' && window.location && window.location.origin) {
      base = window.location.origin + base;
    }
    if (base.charAt(base.length - 1) === '/') base = base.slice(0, -1);
    if (urlPath.charAt(0) !== '/') urlPath = '/' + urlPath;
    return base + urlPath + (query.length ? '?' + query.join('&') : '');
  }

  function buildRequest(spec, op, method, path, params, body) {
    var url = buildUrl(spec, path, params);
    var headers = [];
    function addHeader(name, value) {
      for (var i = 0; i < headers.length; i++) {
        if (headers[i][0].toLowerCase() === name.toLowerCase()) return;
      }
      headers.push([name, value]);
    }
    var sec = securityHeaders(spec, op);
    for (var i = 0; i < sec.length; i++) addHeader(sec[i][0], sec[i][1]);
    for (var h = 0; h < params.length; h++) {
      if (params[h].location === 'header') {
        var hv = paramValue(params[h]);
        if (hv !== '') addHeader(params[h].name, hv);
      }
    }
    var hasAccept = false;
    for (var p = 0; p < params.length; p++) {
      if (params[p].location === 'header' && params[p].name.toLowerCase() === 'accept') hasAccept = true;
    }
    if (!hasAccept) addHeader('Accept', 'application/json');
    var bodyText = '';
    if (body) {
      var value = mediaSample(spec, body);
      if (value !== undefined) bodyText = JSON.stringify(value, null, 2);
      if (bodyText) addHeader('Content-Type', body.type || 'application/json');
    }
    return { url: url, headers: headers, body: bodyText };
  }

  function shellSingle(text) {
    return "'" + String(text).replace(/'/g, "'\\''") + "'";
  }

  function buildCurl(method, req) {
    var out = 'curl -X ' + method + ' ' + shellSingle(req.url);
    for (var i = 0; i < req.headers.length; i++) {
      out += ' \\\n  -H ' + shellSingle(req.headers[i][0] + ': ' + req.headers[i][1]);
    }
    if (req.body) out += ' \\\n  -d ' + shellSingle(req.body);
    return out;
  }

  function buildJs(method, req) {
    var lines = [];
    lines.push('async function main() {');
    lines.push("  const res = await fetch('" + String(req.url).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "', {");
    lines.push("    method: '" + method + "',");
    if (req.headers.length) {
      lines.push('    headers: {');
      for (var i = 0; i < req.headers.length; i++) {
        var name = String(req.headers[i][0]).replace(/'/g, "\\'");
        var value = String(req.headers[i][1]).replace(/'/g, "\\'");
        lines.push("      '" + name + "': '" + value + "',");
      }
      lines.push('    },');
    }
    if (req.body) {
      lines.push('    body: JSON.stringify(' + req.body.split('\n').join('\n    ') + '),');
    }
    lines.push('  });');
    lines.push("  if (!res.ok) throw new Error('HTTP ' + res.status);");
    lines.push('  const data = await res.json();');
    lines.push('  console.log(data);');
    lines.push('}');
    lines.push('main().catch(console.error);');
    return lines.join('\n');
  }

  function pyString(text) {
    return '"' + String(text).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';
  }

  function buildPython(method, req) {
    var lines = [];
    lines.push('import json');
    lines.push('import urllib.request');
    lines.push('');
    lines.push('url = ' + pyString(req.url));
    lines.push('headers = {');
    for (var i = 0; i < req.headers.length; i++) {
      lines.push('    ' + pyString(req.headers[i][0]) + ': ' + pyString(req.headers[i][1]) + ',');
    }
    lines.push('}');
    if (req.body) lines.push('payload = ' + pyString(req.body) + '.encode("utf-8")');
    lines.push('req = urllib.request.Request(url, ' + (req.body ? 'data=payload, ' : '') + 'headers=headers, method=' + pyString(method) + ')');
    lines.push('with urllib.request.urlopen(req) as response:');
    lines.push('    print(response.status)');
    lines.push('    print(response.read().decode("utf-8"))');
    return lines.join('\n');
  }

  function buildGo(method, req) {
    var lines = [];
    lines.push('package main');
    lines.push('');
    lines.push('import (');
    lines.push('\t"fmt"');
    lines.push('\t"io"');
    lines.push('\t"net/http"');
    if (req.body) lines.push('\t"strings"');
    lines.push(')');
    lines.push('');
    lines.push('func main() {');
    lines.push('\turl := ' + JSON.stringify(req.url));
    if (req.body) lines.push('\tpayload := ' + JSON.stringify(req.body));
    lines.push('\treq, err := http.NewRequest(' + JSON.stringify(method) + ', url, ' + (req.body ? 'strings.NewReader(payload)' : 'nil') + ')');
    lines.push('\tif err != nil { panic(err) }');
    for (var i = 0; i < req.headers.length; i++) {
      lines.push('\treq.Header.Set(' + JSON.stringify(req.headers[i][0]) + ', ' + JSON.stringify(req.headers[i][1]) + ')');
    }
    lines.push('\tres, err := http.DefaultClient.Do(req)');
    lines.push('\tif err != nil { panic(err) }');
    lines.push('\tdefer res.Body.Close()');
    lines.push('\tdata, _ := io.ReadAll(res.Body)');
    lines.push('\tfmt.Println(res.Status)');
    lines.push('\tfmt.Println(string(data))');
    lines.push('}');
    return lines.join('\n');
  }

  function buildRust(method, req) {
    var lines = [];
    lines.push('use reqwest::blocking::Client;');
    lines.push('');
    lines.push("fn main() -> Result<(), Box<dyn std::error::Error>> {");
    lines.push('    let client = Client::new();');
    var requestLine = '    let res = client.request(reqwest::Method::from_bytes(b' + JSON.stringify(method) + ')?, ' + JSON.stringify(req.url) + ')';
    lines.push(requestLine);
    for (var i = 0; i < req.headers.length; i++) {
      lines.push('        .header(' + JSON.stringify(req.headers[i][0]) + ', ' + JSON.stringify(req.headers[i][1]) + ')');
    }
    if (req.body) lines.push('        .body(' + JSON.stringify(req.body) + ')');
    lines.push('        .send()?;');
    lines.push('    println!("{} {}", res.status(), res.text()?);');
    lines.push('    Ok(())');
    lines.push('}');
    return lines.join('\n');
  }

  function buildBlood(method, req) {
    var lines = [];
    var ml = method.toLowerCase();
    lines.push('namespace client');
    lines.push('');
    lines.push('pub fn main() fails { http.ClientError, http.InvalidHeader, std.sys.IoError } {');
    lines.push('    provide { http.Client.Host } {');
    lines.push('        let req = http.ClientRequest.' + ml + '("' + String(req.url).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '")');
    for (var i = 0; i < req.headers.length; i++) {
      var name = String(req.headers[i][0]).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      var value = String(req.headers[i][1]).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      lines.push('            .with_header("' + name + '", "' + value + '")?');
    }
    if (req.body) {
      lines.push('            .with_json_body("""' + String(req.body).replace(/"""/g, '\\"\\"\\"') + '""")');
    }
    lines.push('        let res = http.Client.execute(req)?');
    lines.push('        let body: str = res.text()?');
    lines.push('        std.sys.Stdio.write_out("${res.status} ${body}\\n")?');
    lines.push('    }');
    lines.push('}');
    return lines.join('\n');
  }

  function slugPart(text) {
    return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function tagLabel(tag) {
    if (!tag || tag === 'default') return 'Endpoints';
    return tag.replace(/[_-]+/g, ' ').replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
  }

  function uniqueAnchor(base, used) {
    var prefix = base || 'op';
    var candidate = prefix;
    var n = 2;
    while (used[candidate]) {
      candidate = prefix + '-' + n;
      n += 1;
    }
    used[candidate] = true;
    return candidate;
  }

  function makeTable(headers, rows) {
    var wrap = el('div', 'vd-table-wrap');
    var table = el('table', 'vd-table');
    var thead = el('thead');
    var tr = el('tr');
    for (var i = 0; i < headers.length; i++) tr.appendChild(el('th', '', headers[i]));
    thead.appendChild(tr);
    table.appendChild(thead);
    var tbody = el('tbody');
    for (var r = 0; r < rows.length; r++) {
      var row = el('tr');
      for (var c = 0; c < rows[r].length; c++) {
        var cell = el('td');
        var value = rows[r][c];
        if (value && typeof value === 'object' && value.nodeType) cell.appendChild(value);
        else cell.textContent = value === undefined || value === null ? '' : String(value);
        row.appendChild(cell);
      }
      tbody.appendChild(row);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function codeCell(text) {
    return el('code', '', text);
  }

  function descCell(description) {
    if (!description) return '';
    var span = el('span', 'vd-field-desc', description);
    return span;
  }

  function requiredLabel(req) {
    return el('span', req ? 'vd-req' : 'vd-opt', req ? 'required' : 'optional');
  }

  function renderFieldsBlock(parent, spec, schema, title, schemaLabel) {
    var fields = fieldsFromSchema(spec, schema);
    var h = el('h3', '', title);
    if (schemaLabel) h.appendChild(el('span', 'vd-schema-name', schemaLabel));
    parent.appendChild(h);
    if (fields.length) {
      var rows = [];
      for (var i = 0; i < fields.length; i++) {
        var f = fields[i];
        var nameCell = el('span');
        nameCell.appendChild(codeCell(f.name));
        if (f.description) nameCell.appendChild(el('span', 'vd-field-desc', f.description));
        rows.push([nameCell, f.type, requiredLabel(f.required), f.rules]);
      }
      parent.appendChild(makeTable(['Field', 'Type', 'Required', 'Rules'], rows));
    } else {
      var pre = el('pre', 'vd-pre');
      pre.appendChild(el('code', '', JSON.stringify(effectiveSchema(spec, schema), null, 2)));
      parent.appendChild(pre);
    }
  }

  function fallbackCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  function makeSampleCard(title, statusText, panels) {
    var card = el('div', 'vd-sample-card');
    var head = el('div', 'vd-sample-head');
    head.appendChild(el('span', 'vd-sample-title', title));
    if (statusText) head.appendChild(el('span', 'vd-sample-status', statusText));
    var tabs = el('div', 'vd-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', title + ' samples');
    head.appendChild(tabs);
    var copyBtn = el('button', 'vd-copy', 'Copy');
    copyBtn.type = 'button';
    copyBtn.setAttribute('aria-label', 'Copy ' + title + ' sample');
    head.appendChild(copyBtn);
    card.appendChild(head);

    var tabButtons = [];
    var preNodes = [];
    function selectPanel(index) {
      for (var i = 0; i < panels.length; i++) {
        var on = i === index;
        preNodes[i].hidden = !on;
        tabButtons[i].classList.toggle('active', on);
        tabButtons[i].setAttribute('aria-selected', on ? 'true' : 'false');
        tabButtons[i].setAttribute('tabindex', on ? '0' : '-1');
      }
      copyBtn.setAttribute('aria-label', 'Copy ' + panels[index].label + ' ' + title + ' sample');
    }
    for (var p = 0; p < panels.length; p++) {
      (function (index) {
        var panel = panels[index];
        uid += 1;
        var panelId = 'vd-panel-' + uid;
        var btn = el('button', 'vd-tab', panel.label);
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-controls', panelId);
        btn.setAttribute('aria-selected', 'false');
        btn.addEventListener('click', function () { selectPanel(index); });
        btn.addEventListener('keydown', function (event) {
          var next = -1;
          if (event.key === 'ArrowRight') next = (index + 1) % panels.length;
          else if (event.key === 'ArrowLeft') next = (index - 1 + panels.length) % panels.length;
          else if (event.key === 'Home') next = 0;
          else if (event.key === 'End') next = panels.length - 1;
          if (next < 0) return;
          event.preventDefault();
          selectPanel(next);
          tabButtons[next].focus();
        });
        tabs.appendChild(btn);
        tabButtons.push(btn);
        var pre = el('pre', 'vd-pre');
        pre.id = panelId;
        pre.setAttribute('role', 'tabpanel');
        pre.setAttribute('data-lang', panel.lang);
        var code = el('code', '', panel.code);
        pre.appendChild(code);
        if (index !== 0) pre.hidden = true;
        card.appendChild(pre);
        preNodes.push(pre);
      })(p);
    }
    if (panels.length) selectPanel(0);
    copyBtn.addEventListener('click', function () {
      var active = 0;
      for (var i = 0; i < preNodes.length; i++) {
        if (!preNodes[i].hidden) { active = i; break; }
      }
      var text = preNodes[active] ? preNodes[active].textContent || '' : '';
      function done() {
        copyBtn.textContent = 'Copied';
        copyBtn.classList.add('copied');
        window.setTimeout(function () {
          copyBtn.textContent = 'Copy';
          copyBtn.classList.remove('copied');
        }, 1400);
      }
      function failed() {
        if (fallbackCopy(text)) done();
        else copyBtn.textContent = 'Press Ctrl+C';
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, failed);
      } else {
        failed();
      }
    });
    return card;
  }

  function renderEndpoint(spec, record) {
    var op = record.op;
    var method = record.method;
    var path = record.path;
    var params = collectParams(spec, record.pathItem, op);
    var body = requestBodyInfo(spec, op);
    var response = responseInfo(spec, op);

    var details = el('details', 'vd-ep');
    details.id = record.anchor;
    details.setAttribute('data-method', method);
    details.setAttribute('data-tag', record.tag);
    details.setAttribute('data-anchor', record.anchor);

    var summary = el('summary', 'vd-ep-summary');
    var methodBadge = el('span', 'vd-method vd-method-' + method.toLowerCase(), method);
    summary.appendChild(methodBadge);
    summary.appendChild(el('code', 'vd-ep-path', path));
    var summaryText = op.summary || op.operationId || '';
    if (summaryText) summary.appendChild(el('span', 'vd-ep-title', summaryText));
    summary.appendChild(el('span', 'vd-ep-chevron'));
    summary.setAttribute('aria-label', method + ' ' + path + (summaryText ? ' - ' + summaryText : ''));
    details.appendChild(summary);

    var bodyNode = el('div', 'vd-ep-body');
    details.appendChild(bodyNode);

    var chips = el('div', 'vd-meta');
    var authNames = securityNames(spec, op);
    chips.appendChild(el('span', 'vd-chip vd-chip-accent', authNames.length ? 'Auth: ' + authNames.join(', ') : 'Public'));
    if (op.operationId) chips.appendChild(el('span', 'vd-chip', op.operationId));
    if (op['x-vein-kind']) {
      var kindText = op['x-vein-kind'] === 'sse' ? 'SSE stream' : (op['x-vein-kind'] === 'websocket' ? 'WebSocket' : op['x-vein-kind']);
      chips.appendChild(el('span', 'vd-chip vd-chip-kind', kindText));
    }
    if (op['x-vein-execution'] === 'worker') chips.appendChild(el('span', 'vd-chip vd-chip-kind', 'Worker route'));
    for (var sr = 0; sr < response.rows.length; sr++) {
      chips.appendChild(el('span', 'vd-chip', statusLabel(response.rows[sr].code, response.rows[sr].description)));
    }
    bodyNode.appendChild(chips);

    if (op.description) {
      bodyNode.appendChild(el('p', 'vd-desc', op.description));
    }

    if (params.length) {
      bodyNode.appendChild(el('h3', '', 'Parameters'));
      var paramRows = [];
      for (var p = 0; p < params.length; p++) {
        var param = params[p];
        var nameNode = el('span');
        nameNode.appendChild(codeCell(param.name));
        if (param.description) nameNode.appendChild(el('span', 'vd-field-desc', param.description));
        paramRows.push([nameNode, param.location, typeLabel(spec, param.schema), requiredLabel(param.required), rulesText(effectiveSchema(spec, param.schema))]);
      }
      bodyNode.appendChild(makeTable(['Name', 'In', 'Type', 'Required', 'Rules'], paramRows));
    }

    if (body && body.schema) {
      renderFieldsBlock(bodyNode, spec, body.schema, 'Request body', schemaName(body.schema) || body.type);
    }

    if (response.rows.length) {
      bodyNode.appendChild(el('h3', '', 'Responses'));
      var respList = el('div', 'vd-response-list');
      for (var rr = 0; rr < response.rows.length; rr++) {
        var row = el('div', 'vd-response-row');
        row.appendChild(el('span', 'vd-response-status', response.rows[rr].code));
        var rowDesc = response.rows[rr].description || STATUS_TEXT[Number(response.rows[rr].code)] || '';
        row.appendChild(el('span', 'vd-response-desc', rowDesc));
        respList.appendChild(row);
      }
      bodyNode.appendChild(respList);
    }
    if (response.sample && response.sample.media && response.sample.media.schema) {
      renderFieldsBlock(bodyNode, spec, response.sample.media.schema, 'Response body', response.sample.schemaName || response.sample.media.type);
    }

    var req = buildRequest(spec, op, method, path, params, body);
    var reqPanels = [
      { lang: 'curl', label: 'curl', code: buildCurl(method, req) },
      { lang: 'js', label: 'JavaScript', code: buildJs(method, req) },
      { lang: 'python', label: 'Python', code: buildPython(method, req) },
      { lang: 'go', label: 'Go', code: buildGo(method, req) },
      { lang: 'rust', label: 'Rust', code: buildRust(method, req) },
      { lang: 'blood', label: 'Blood', code: buildBlood(method, req) }
    ];
    if (body && body.schema) {
      reqPanels.push({ lang: 'schema', label: 'Schema', code: JSON.stringify(effectiveSchema(spec, body.schema), null, 2) });
    }
    var samples = el('div', 'vd-samples');
    samples.appendChild(makeSampleCard('Request', method, reqPanels));
    if (response.sample) {
      var respPanels = [{ lang: 'json', label: 'JSON', code: JSON.stringify(response.sample.value, null, 2) }];
      if (response.sample.schemaText) respPanels.push({ lang: 'schema', label: 'Schema', code: response.sample.schemaText });
      samples.appendChild(makeSampleCard('Response', statusLabel(response.sample.code, response.sample.description), respPanels));
    }
    bodyNode.appendChild(samples);

    if (op.description || op.summary) {
      details.addEventListener('toggle', function () {
        if (details.open) setActive(record.anchor);
      });
    }
    return details;
  }

  function renderNav(container, groups) {
    clear(container);
    for (var i = 0; i < groups.length; i++) {
      var group = groups[i];
      var details = el('details', 'vd-nav-group');
      details.open = true;
      var summary = el('summary');
      summary.appendChild(el('span', 'vd-nav-label', group.label));
      summary.appendChild(el('span', 'vd-nav-count', String(group.endpoints.length)));
      details.appendChild(summary);
      var links = el('div', 'vd-nav-links');
      for (var j = 0; j < group.endpoints.length; j++) {
        var ep = group.endpoints[j];
        var link = el('a', 'vd-nav-link');
        link.href = '#' + ep.anchor;
        link.setAttribute('data-anchor', ep.anchor);
        link.setAttribute('title', ep.path);
        link.appendChild(el('span', 'vd-method vd-method-' + ep.method.toLowerCase(), ep.method));
        link.appendChild(el('span', 'vd-nav-path', ep.path));
        links.appendChild(link);
        navLinks.push(link);
      }
      details.appendChild(links);
      container.appendChild(details);
    }
  }

  function setActive(anchor) {
    for (var i = 0; i < navLinks.length; i++) {
      var on = navLinks[i].getAttribute('data-anchor') === anchor;
      navLinks[i].classList.toggle('active', on);
      if (on) navLinks[i].setAttribute('aria-current', 'true');
      else navLinks[i].removeAttribute('aria-current');
    }
  }

  function scrollToTarget(node, instant) {
    if (!node || !node.scrollIntoView) return;
    node.scrollIntoView({ block: 'start', behavior: (instant || reduceMotion) ? 'auto' : 'smooth' });
  }

  function openFromHash(instant) {
    var id = (location.hash || '').replace(/^#/, '');
    if (!id) return;
    try { id = decodeURIComponent(id); } catch (e) { /* keep raw */ }
    var ep = byAnchor[id];
    if (ep) {
      ep.details.open = true;
      setActive(id);
      scrollToTarget(ep.details, instant === true);
      return;
    }
    var section = document.getElementById(id);
    if (section) scrollToTarget(section, instant === true);
  }

  function applyFilters() {
    var query = search ? search.value.trim().toLowerCase() : '';
    var method = methodSelect ? methodSelect.value.toUpperCase() : '';
    var visible = 0;
    var filtering = query.length > 0 || method.length > 0;
    for (var i = 0; i < endpoints.length; i++) {
      var ep = endpoints[i];
      var methodOk = !method || ep.method === method;
      var queryOk = !query || ep.haystack.indexOf(query) !== -1;
      var match = methodOk && queryOk;
      ep.details.hidden = !match;
      if (match) {
        visible += 1;
        if (filtering) ep.details.open = true;
      }
    }
    for (var s = 0; s < sections.length; s++) {
      var sec = sections[s];
      var any = false;
      for (var e = 0; e < sec.endpoints.length; e++) {
        if (!sec.endpoints[e].details.hidden) { any = true; break; }
      }
      sec.node.hidden = !any;
      if (sec.navNode) sec.navNode.hidden = !any;
    }
    for (var n = 0; n < navLinks.length; n++) {
      var link = navLinks[n];
      var target = byAnchor[link.getAttribute('data-anchor')];
      var show = target && !target.details.hidden;
      link.hidden = !show;
      if (!show) {
        link.classList.remove('active');
        link.removeAttribute('aria-current');
      }
    }
    var navGroups = document.querySelectorAll('.vd-nav-group');
    for (var g = 0; g < navGroups.length; g++) {
      navGroups[g].hidden = navGroups[g].querySelector('.vd-nav-link:not([hidden])') === null;
    }
    if (countEl) {
      countEl.textContent = filtering ? visible + ' of ' + total + ' endpoints' : total + ' endpoints';
    }
    if (emptyEl) emptyEl.hidden = visible !== 0 || total === 0;
    if (filtering) {
      for (var k = 0; k < endpoints.length; k++) {
        if (!endpoints[k].details.hidden) {
          setActive(endpoints[k].anchor);
          break;
        }
      }
    }
  }

  function buildGroups(spec) {
    var tagDefs = {};
    if (Array.isArray(spec.tags)) {
      for (var t = 0; t < spec.tags.length; t++) {
        if (spec.tags[t] && spec.tags[t].name) tagDefs[spec.tags[t].name] = spec.tags[t].description || '';
      }
    }
    var paths = spec.paths && typeof spec.paths === 'object' ? spec.paths : {};
    var pathKeys = Object.keys(paths).sort();
    var groupMap = {};
    var groupOrder = [];
    var usedAnchors = {};
    var items = [];
    for (var pi = 0; pi < pathKeys.length; pi++) {
      var path = pathKeys[pi];
      var pathItem = paths[path];
      if (!pathItem || typeof pathItem !== 'object') continue;
      for (var mi = 0; mi < METHOD_ORDER.length; mi++) {
        var lower = METHOD_ORDER[mi];
        if (!hasOwn(pathItem, lower)) continue;
        var op = pathItem[lower];
        if (!op || typeof op !== 'object') continue;
        var method = lower.toUpperCase();
        var tag = (Array.isArray(op.tags) && op.tags.length) ? String(op.tags[0]) : 'default';
        var anchor = (typeof op.operationId === 'string' && op.operationId.length)
          ? 'op-' + slugPart(op.operationId)
          : 'op-' + slugPart(method.toLowerCase() + '-' + path);
        anchor = uniqueAnchor(anchor, usedAnchors);
        var record = {
          method: method,
          path: path,
          op: op,
          pathItem: pathItem,
          tag: tag,
          anchor: anchor,
          haystack: [method, path, op.summary || '', op.description || '', op.operationId || '', tag].join(' ').toLowerCase()
        };
        items.push(record);
        if (!hasOwn(groupMap, tag)) {
          groupMap[tag] = { tag: tag, label: tagLabel(tag), description: tagDefs[tag] || '', endpoints: [] };
          groupOrder.push(tag);
        }
        groupMap[tag].endpoints.push(record);
      }
    }
    // Preserve declared tag order first, then extra tags alphabetically.
    var ordered = [];
    if (Array.isArray(spec.tags)) {
      for (var oi = 0; oi < spec.tags.length; oi++) {
        var name = spec.tags[oi] && spec.tags[oi].name;
        if (name && groupMap[name]) ordered.push(groupMap[name]);
      }
    }
    groupOrder.sort();
    for (var gi = 0; gi < groupOrder.length; gi++) {
      var gname = groupOrder[gi];
      var g = groupMap[gname];
      var present = false;
      for (var oq = 0; oq < ordered.length; oq++) {
        if (ordered[oq].tag === gname) { present = true; break; }
      }
      if (!present) ordered.push(g);
    }
    return ordered;
  }

  function renderSpec(spec) {
    endpoints = [];
    sections = [];
    navLinks = [];
    byAnchor = {};
    var groups = buildGroups(spec);
    total = 0;
    clear(content);
    clear(nav);
    clear(mobileNav);

    if (!groups.length) {
      content.appendChild(el('div', 'vd-empty', 'No endpoints are documented in this OpenAPI document.'));
      if (countEl) countEl.textContent = '0 endpoints';
      if (emptyEl) emptyEl.hidden = true;
      return;
    }

    for (var g = 0; g < groups.length; g++) {
      var group = groups[g];
      total += group.endpoints.length;
      var section = el('section', 'vd-tag');
      section.id = 'tag-' + slugPart(group.tag);
      var head = el('header', 'vd-tag-head');
      var headText = el('div');
      headText.appendChild(el('h2', '', group.label));
      if (group.description) headText.appendChild(el('p', '', group.description));
      head.appendChild(headText);
      head.appendChild(el('span', 'vd-tag-count', group.endpoints.length + (group.endpoints.length === 1 ? ' endpoint' : ' endpoints')));
      section.appendChild(head);
      var secRecord = { node: section, navNode: null, endpoints: [] };
      for (var e = 0; e < group.endpoints.length; e++) {
        var record = group.endpoints[e];
        var details = renderEndpoint(spec, record);
        record.details = details;
        record.sec = secRecord;
        section.appendChild(details);
        endpoints.push(record);
        secRecord.endpoints.push(record);
        byAnchor[record.anchor] = record;
      }
      content.appendChild(section);
      sections.push(secRecord);
    }

    if (notesEl) {
      notesEl.hidden = false;
    }

    renderNav(nav, groups);
    var desktopNavNodes = Array.prototype.slice.call(nav.querySelectorAll('.vd-nav-group'));
    for (var dn = 0; dn < desktopNavNodes.length; dn++) {
      for (var ds = 0; ds < sections.length; ds++) {
        if (sections[ds].node.id === 'tag-' + slugPart(groups[dn] ? groups[dn].tag : '')) sections[ds].navNode = desktopNavNodes[dn];
      }
    }
    renderNav(mobileNav, groups);
    var mobileGroups = Array.prototype.slice.call(mobileNav.querySelectorAll('.vd-nav-group'));
    for (var mg = 0; mg < mobileGroups.length; mg++) {
      if (mg < sections.length) sections[mg].mobileNavNode = mobileGroups[mg];
    }
    if (countEl) countEl.textContent = total + ' endpoints';
    if (mobileSummary) mobileSummary.textContent = 'Browse endpoints (' + total + ')';

    attachNavEvents(nav);
    attachNavEvents(mobileNav);
    if (root.getAttribute('data-ready') !== 'true') {
      bindStaticEvents();
      root.setAttribute('data-ready', 'true');
    }
    applyFilters();
    openFromHash(true);
  }

  function bindStaticEvents() {
    if (search) {
      search.addEventListener('input', applyFilters);
      search.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
          search.value = '';
          applyFilters();
          search.blur();
        }
      });
    }
    if (methodSelect) {
      methodSelect.addEventListener('change', applyFilters);
    }
    if (expandBtn) {
      expandBtn.addEventListener('click', function () {
        for (var i = 0; i < endpoints.length; i++) {
          if (!endpoints[i].details.hidden) endpoints[i].details.open = true;
        }
      });
    }
    if (collapseBtn) {
      collapseBtn.addEventListener('click', function () {
        for (var i = 0; i < endpoints.length; i++) {
          if (!endpoints[i].details.hidden) endpoints[i].details.open = false;
        }
      });
    }
    document.addEventListener('keydown', function (event) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      var tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (search) {
        event.preventDefault();
        search.focus();
        search.select();
      }
    });
    window.addEventListener('hashchange', function () { openFromHash(false); });
    var ticking = false;
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        ticking = false;
        var current = '';
        for (var i = 0; i < endpoints.length; i++) {
          var ep = endpoints[i];
          if (ep.details.hidden) continue;
          if (ep.details.getBoundingClientRect().top <= 150) current = ep.anchor;
        }
        if (current) setActive(current);
      });
    }, { passive: true });
  }

  function attachNavEvents(container) {
    container.addEventListener('click', function (event) {
      var target = event.target;
      while (target && target !== container && !(target.classList && target.classList.contains('vd-nav-link'))) {
        target = target.parentNode;
      }
      if (!target || target === container) return;
      event.preventDefault();
      var anchor = target.getAttribute('data-anchor');
      var ep = byAnchor[anchor];
      if (!ep) return;
      ep.details.open = true;
      setActive(anchor);
      var mobile = target.closest ? target.closest('.vd-mobile-nav') : null;
      if (mobile) mobile.open = false;
      if (history.pushState) history.pushState(null, '', '#' + anchor);
      else location.hash = anchor;
      scrollToTarget(ep.details, false);
    });
  }

  function showError(message) {
    clear(content);
    if (nav) clear(nav);
    if (mobileNav) clear(mobileNav);
    if (countEl) countEl.textContent = '';
    var box = el('div', 'vd-state vd-error');
    box.setAttribute('role', 'alert');
    box.appendChild(el('strong', '', 'Could not load the API reference'));
    box.appendChild(el('span', '', message + ' '));
    var link = el('a', '', 'Open the OpenAPI JSON');
    link.href = openapiUrl;
    box.appendChild(link);
    content.appendChild(box);
    if (emptyEl) emptyEl.hidden = true;
  }

  fetch(openapiUrl, { headers: { 'Accept': 'application/json' }, credentials: 'same-origin' })
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status + (res.statusText ? ' ' + res.statusText : ''));
      return res.json();
    })
    .then(function (spec) {
      if (!spec || typeof spec !== 'object') throw new Error('Invalid OpenAPI document');
      renderSpec(spec);
    })
    .catch(function (err) {
      showError(err && err.message ? err.message : 'Unable to load the OpenAPI document.');
    });
})();
