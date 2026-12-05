

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

var last_buzz = new Date().getTime();

var COOLDOWN_MS = 250;

// Cooldown pie (see #buzzer::after in style.css): while the buzzer is locked,
// a white disc in its center empties clockwise; the CSS reads --cd
// (1 = just pressed, 0 = ready).
// Where the browser can animate a registered custom property, a CSS animation
// drives --cd, so the browser renders every frame with no JavaScript per
// frame. Older browsers fall back to requestAnimationFrame.
// Either way the animation is only decoration: a timer re-enables the buzzer,
// because browsers pause animations in background tabs and a stalled pie must
// never leave a buzzer locked.
var CSS_PIE = false;
try {
    CSS.registerProperty({name: "--cd", syntax: "<number>", inherits: true, initialValue: "0"});
    CSS_PIE = true;
} catch (e) {}

function pie_frame(button, start) {
    var left = 1 - (performance.now() - start) / COOLDOWN_MS;
    if (left <= 0 || !button.disabled) {
        button.style.setProperty("--cd", 0);
        return;
    }
    button.style.setProperty("--cd", left);
    requestAnimationFrame(function () { pie_frame(button, start); });
}

function start_pie(button) {
    if (CSS_PIE) {
        button.style.setProperty("--cooldown-ms", COOLDOWN_MS + "ms");
        button.classList.remove("cooling");
        void button.offsetWidth;  // restart the animation
        button.classList.add("cooling");
    } else {
        pie_frame(button, performance.now());
    }
}

function end_pie(button) {
    button.classList.remove("cooling");
    button.style.setProperty("--cd", 0);
}

async function buzz() {
    if (!$("#buzzer").prop("disabled")) {
        var button = document.getElementById("buzzer");
        send("BUZZ");
        $(button).prop("disabled", true);
        start_pie(button);

        setTimeout(function () {
            $(button).prop("disabled", false);
            end_pie(button);
        }, COOLDOWN_MS);
    };
}

var current_page = "";
function load_page(pagename) {
    console.log("loading page "+pagename);
    if (!!current_page) {
        console.log("hiding page "+current_page);
        $("."+current_page+"-page").hide();
    }
    try {
        if (pagename !== null && pagename != "null") {
            console.log("showing page "+pagename);
            $("."+pagename+"-page").show();
        }
    } catch {
        console.log("failed");
        return 1;
    }
    current_page = pagename;
    return 0;
}

function setToken(token) {
  var d = new Date();
  d.setTime(d.getTime() + (24*60*60*1000)); // lasts 24 hour
  var expires = "expires="+ d.toUTCString();
  document.cookie = "token=" + token + ";" + expires + ";path=/";
}

function getToken() {
  var name = "token=";
  var decodedCookie = decodeURIComponent(document.cookie);
  var ca = decodedCookie.split(';');
  for(var i = 0; i <ca.length; i++) {
    var c = ca[i];
    while (c.charAt(0) == ' ') {
      c = c.substring(1);
    }
    if (c.indexOf(name) == 0) {
      return c.substring(name.length, c.length);
    }
  }
  return "";
}

function send(msg, text="") {
    var message = {message:msg, text: text};
    updater.socket.send(JSON.stringify(message));
}
function wagerForm() {
    var amount =$("input[name='wager']").val().replace(/[\s,]/g, '');
    if (amount != "") {
        send("WAGER", amount);
        load_page(null);
    }
    return false;
}
function answerForm() {
    var answer = $("input[name='answer']").val();
    send("ANSWER",answer);
    document.activeElement.blur();
    load_page(null);
    return false;
}

function nameForm(name) {
    console.log(name);
    send("NAME",name);
}

function set_max_wager(score) {
    $(".wager_input").attr("max", Math.max(0, score));
    $(".wager_input").attr("min",0);
    console.log("Max wager:" + $(".wager_input").attr("max"));
}

const padding = 2;
const canvasratio = 1.3422;

var signaturePad;

function resizeCanvas() {
    const ratio =  Math.max(window.devicePixelRatio || 1, 1);
    const canvas = document.querySelector("canvas");
    canvas.width = canvas.offsetWidth * ratio;
    canvas.height = canvas.width / canvasratio;
    canvas.getContext("2d").scale(ratio, ratio);
    signaturePad.clear(); // otherwise isEmpty() might return incorrect value
}


$(document).ready(function() {
    if (!window.console) window.console = {};
    if (!window.console.log) window.console.log = function() {};

    updater.start();

    const canvas = document.querySelector("canvas");
    canvas.style.width = "100%";

    signaturePad = new SignaturePad(canvas, {
        penColor: "#ffffff",
        backgroundColor: "#1010a1"
    });


    window.addEventListener("resize", resizeCanvas);
    // resizeCanvas();

    var cookie = getToken();
    if (cookie != "") {
        console.log("checking token "+cookie)
        updater.socket.onopen = function (event) {
            updater.socket.send(JSON.stringify({message:"CHECK_IF_EXISTS", text:cookie}));
        };
    } else {
        console.log("no cookie")
        load_page("name");
        resizeCanvas();
    };


    $("#clear-button").on("click", function () {
        signaturePad.clear()
    });

    $("#undo-button").on("click", function () {
        const data = signaturePad.toData();

        if (data) {
            data.pop(); // remove the last dot or line
            signaturePad.fromData(data);
        }
    });

    $("#prompt-button").on("click", function () {
        let name = prompt("Enter name", "");
        if (name != null) {
            nameForm(name);
        };
    });

    $("#submit-button").on("click", function () {
        if (!signaturePad.isEmpty()) {
            let image = signaturePad.toDataURL();
            console.log(image);
            nameForm(image);
        };
    });
});





var updater = {
    socket: null,

    start: function() {
        var url = "ws://" + location.host + "/buzzersocket";
        updater.socket = new WebSocket(url);
        updater.socket.onclose = function(event) { location.reload(true); };
        updater.socket.onmessage = function(event) {
            jsondata = JSON.parse(event.data);
            switch (jsondata.message) {
                case "GAMEFULL":
                    alert("Game has too many players!")
                    window.location.reload()
                    break;
                case "GAMESTARTED":
                    alert("Game has started!")
                    break;
                case "TOKEN":
                    load_page("buzz");
                    setToken(jsondata.text);
                    break;
                case "NEW":
                    load_page("name");
                    resizeCanvas();
                    break;
                case "EXISTS":
                    console.log("Already exists" + jsondata.text);
                    state = JSON.parse(jsondata.text);
                    set_max_wager(state.score);
                    load_page(state.page);
                    break;
                case "PROMPTWAGER":
                    set_max_wager(jsondata.text);
                    load_page("wager");
                    break;
                case "BACK":
                    load_page("buzz");
                    break;
                case "PROMPTANSWER":
                    load_page("answer");
                    break;
                case "TOOLATE":
                    answerForm();
                    break;
            }
        }
    }
};



