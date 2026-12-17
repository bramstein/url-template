## A JavaScript URI template implementation

This is a simple URI template implementation following the [RFC 6570 URI Template specification](http://tools.ietf.org/html/rfc6570). The implementation supports all levels defined in the specification and is extensively tested.

## Installation

For use with Node.js or build tools you can install it through npm:

```sh
$ npm install url-template
```

If you want to use it directly in a browser use a CDN like [Skypack](https://www.skypack.dev/view/url-template).

## Example

```js
import { parseTemplate } from 'url-template';

const emailUrlTemplate = parseTemplate('/{email}/{folder}/{id}');
const emailUrl = emailUrlTemplate.expand({
  email: 'user@domain',
  folder: 'test',
  id: 42
});

console.log(emailUrl);
// Returns '/user@domain/test/42'
```

## A note on error handling and reporting

The RFC states that errors in the templates could optionally be handled and reported to the user. This implementation takes a slightly different approach in that it tries to do a best effort template expansion and leaves erroneous expressions in the returned URI instead of throwing errors. So for example, the incorrect expression `{unclosed` will return `{unclosed` as output. The same goes for expressions that do not match the RFC grammar, such as an unknown operator (`{!var}`), an invalid variable name (`{x, y}`), a prefix outside 1 to 9999 (`{var:0}`), or a prefix on a list or associative array (`{list:1}`): they are copied to the output unexpanded. This leaves incorrect URLs to be handled by your URL library of choice.

## Expanding untrusted values

Simple expansion (`{var}`) and the `.`, `/`, `;`, `?` and `&` operators percent-encode every character except letters, digits, `-`, `.`, `_` and `~`. A value expanded with them cannot add a path segment, a query parameter or a fragment.

Reserved expansion (`{+var}`) and fragment expansion (`{#var}`) are different. As the RFC requires, they leave reserved characters such as `/`, `?`, `#`, `&` and `=` unencoded, so a value can change the structure of the URL:

```js
parseTemplate('/files/{+path}').expand({ path: '../admin?debug=1#top' });
// Returns '/files/../admin?debug=1#top'

parseTemplate('/files/{path}').expand({ path: '../admin?debug=1#top' });
// Returns '/files/..%2Fadmin%3Fdebug%3D1%23top'
```

When a value comes from a user or another untrusted source:

- Use `{+var}` and `{#var}` only for values you trust. Use `{var}`, `{/var}` or `{?var}` for the rest.
- `.` is never encoded, so `{/var}` with the value `..` gives `/..`, which points to the parent path once the URL is resolved. Reject `.` and `..` if a value becomes a path segment.
- The result is a URI, not HTML. Escape it like any other string before you put it in an HTML page or attribute: reserved expansion leaves characters such as `'` and `&` unencoded.

## Supported Node.js versions

The same versions that are [actively supported by Node.js](https://github.com/nodejs/release#release-schedule) are also supported by `url-template`, older versions of Node.js might be compatible as well, but are not actively tested against.
