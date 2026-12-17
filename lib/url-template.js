// Replaces lone surrogates with U+FFFD. encodeURI and encodeURIComponent
// throw a URIError on them, and they can come from untrusted input, for
// example JSON.parse('"\\ud800"').
function toWellFormed(str) {
  return str.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');
}

// Converts a value to a string without throwing. String() throws for objects
// without a usable toString or valueOf, such as JSON.parse('{"toString":1}')
// or Object.create(null); those give '[object Object]', like other objects.
function stringify(value) {
  try {
    return String(value);
  } catch (e) {
    return Object.prototype.toString.call(value);
  }
}

// Encodes `str` with `encode`, but copies pct-encoded triplets ("%XX") as
// they are. Splitting on a capturing group puts the triplets at the odd
// indices, so only those are left alone.
function encodePreservingTriplets(str, encode) {
  return str.split(/(%[0-9A-Fa-f]{2})/g).map(function (part, i) {
    return i % 2 === 1 ? part : encode(part);
  }).join('');
}

function encodeReserved(str) {
  return encodePreservingTriplets(toWellFormed(str), function (part) {
    return encodeURI(part).replace(/%5B/g, '[').replace(/%5D/g, ']');
  });
}

function encodeUnreserved(str) {
  return encodeURIComponent(toWellFormed(str)).replace(/[!'()*]/g, function (c) {
    return '%' + c.charCodeAt(0).toString(16).toUpperCase();
  });
}

// Variable names may contain pct-encoded triplets (RFC 6570, section 2.3);
// those are already encoded and must not be encoded again.
function encodeVarname(str) {
  return encodePreservingTriplets(str, encodeUnreserved);
}

function encodeString(operator, str) {
  return (operator === '+' || operator === '#') ? encodeReserved(str) : encodeUnreserved(str);
}

// `name` is already encoded: a variable name or an encoded member name.
function encodeValue(operator, value, name) {
  value = encodeString(operator, stringify(value));

  if (name) {
    // An empty value under ";" gives the name alone (RFC 6570, section 3.2.7).
    return name + (operator === ';' && value === '' ? '' : '=' + value);
  } else {
    return value;
  }
}

function isDefined(value) {
  return value !== undefined && value !== null;
}

function isKeyOperator(operator) {
  return operator === ';' || operator === '&' || operator === '?';
}

function getValues(context, operator, key, modifier) {
  var value = context[key],
      result = [];

  // A prefix applies only to strings (RFC 6570, section 2.4.1).
  if (modifier && modifier !== '*' && isDefined(value) && typeof value === 'object') {
    return null;
  }

  if (isDefined(value) && value !== '') {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      value = value.toString();

      if (modifier && modifier !== '*') {
        // The prefix length counts characters, not UTF-16 code units, so a
        // surrogate pair is never split (RFC 6570, section 2.4.1).
        value = Array.from(value).slice(0, parseInt(modifier, 10)).join('');
      }

      result.push(encodeValue(operator, value, isKeyOperator(operator) ? encodeVarname(key) : null));
    } else {
      if (modifier === '*') {
        if (Array.isArray(value)) {
          value.filter(isDefined).forEach(function (value) {
            result.push(encodeValue(operator, value, isKeyOperator(operator) ? encodeVarname(key) : null));
          });
        } else {
          Object.keys(value).forEach(function (k) {
            if (isDefined(value[k])) {
              result.push(encodeValue(operator, value[k], encodeString(operator, k)));
            }
          });
        }
      } else {
        var tmp = [];

        if (Array.isArray(value)) {
          value.filter(isDefined).forEach(function (value) {
            tmp.push(encodeValue(operator, value));
          });
        } else {
          Object.keys(value).forEach(function (k) {
            if (isDefined(value[k])) {
              tmp.push(encodeString(operator, k));
              tmp.push(encodeValue(operator, value[k]));
            }
          });
        }

        if (tmp.length !== 0) {
          if (isKeyOperator(operator)) {
            result.push(encodeVarname(key) + '=' + tmp.join(','));
          } else {
            result.push(tmp.join(','));
          }
        }
      }
    }
  } else {
    if (operator === ';') {
      if (isDefined(value)) {
        result.push(encodeVarname(key));
      }
    } else if (value === '' && (operator === '&' || operator === '?')) {
      result.push(encodeVarname(key) + '=');
    } else if (value === '') {
      result.push('');
    }
  }
  return result;
}

// A varspec from RFC 6570, section 2.3 and 2.4: a name of varchars and
// pct-encoded triplets with single dots between them, then a prefix of
// 1 to 9999 characters or an explode.
var VARSPEC = /^(?:\w|%[0-9A-Fa-f]{2})+(?:\.(?:\w|%[0-9A-Fa-f]{2})+)*(?::[1-9]\d{0,3}|\*)?$/;

export function parseTemplate(template) {
  var operators = ['+', '#', '.', '/', ';', '?', '&'];

  return {
    expand: function (context) {
      return template.replace(/\{([^\{\}]+)\}|([^\{\}]+)/g, function (_, expression, literal) {
        if (expression) {
          var original = '{' + expression + '}',
              operator = null,
              values = [];

          if (operators.indexOf(expression.charAt(0)) !== -1) {
            operator = expression.charAt(0);
            expression = expression.substr(1);
          }

          // An invalid expression is copied to the result unexpanded
          // (RFC 6570, section 3).
          var valid = expression.split(/,/g).every(function (variable) {
            if (!VARSPEC.test(variable)) {
              return false;
            }
            var tmp = /([^:\*]*)(?::(\d+)|(\*))?/.exec(variable),
                result = getValues(context, operator, tmp[1], tmp[2] || tmp[3]);
            values.push.apply(values, result || []);
            return result !== null;
          });

          if (!valid) {
            return original;
          }

          if (operator && operator !== '+') {
            var separator = ',';

            if (operator === '?') {
              separator = '&';
            } else if (operator !== '#') {
              separator = operator;
            }
            return (values.length !== 0 ? operator : '') + values.join(separator);
          } else {
            return values.join(',');
          }
        } else {
          return encodeReserved(literal);
        }
      });
    }
  };
}
