<?php
error_reporting(0);
// MySQL Settings
$mysql_host="localhost";
$mysql_login="admin";
$mysql_password="admin";
$my_database="tds";

// IP Access to Admin Panel
$is_ip_access = 1; // 1 - On, 0 - Off
$ip_access = array(
"88.237.200.", 
"124.168.119.152"
); // IP-address

// TDS Settings
$login = "admin"; //Логин для доступа к админке скрипта
$password="admin"; //Пароль для доступа к админке скрипта
$email="mail@mail.ru"; // E-Mail для отправки сообщений UpTime бота и т.д.

$key_file = "ppc_keys.txt";
$tds_key_if_empty = file($key_file); // Если передался пустой кей, заменить его на этот (для русских кеев кодировка Windows-1251)

$redic_script = "go.php"; // Имя срипта редиректа. Можете переименовать его на любой и прописать сюда новое имя

$scripturl = 'http://' . $_SERVER['HTTP_HOST'] . substr($_SERVER['SCRIPT_NAME'],  0, strlen($_SERVER['SCRIPT_NAME']) - strlen(basename($_SERVER['SCRIPT_NAME'])) - 1) . '/';

$reserved_url="http://www.google.com"; //Резервный урл, на который льется траф при ошибках
$reserved_url = "http://google.com";
$reserved_send_param = true; // Слать параметры на резервынй урл? true/false
//(не настроены ауты для схемы,
//неправильный sid схемы в запросе, слишком жесткие условия фильтров и т.д.)

// Стоп слова в GET/POST-параметрах
$stop_words=" and | or |union |where |char|order |select |insert |update |exec|shell|system|<html|<script|<java|<style|<head|<table|<div|<spin|<object|<img|<a| href|file|open|\/*\|\*\/";

//Отбраковывать без поддрежки кук как ботов?
$nocookies_bot=false;
$nocookies_bot_url="http://google.com";  // куда отправим бота?
$bot_is_stats=false; // пишем бота в стату?

$geoIP_base = "worldip"; // Какую базу GeoIP использовать (
                         // worldip - http://www.wipmania.com/ru/base/ (папка worldip)
                         // maxmind - http://www.maxmind.com/app/country (папка geoip)
                         // )

$nogeoip="allow"; //Что делать, если не обнаружен GeoIP, т.е. если не определился код страны
//Если ввести allow  - то все ауты будут разрешены (т.е. как будто у них прописано ALL)
//Если ввести block  - то все не-ALL ауты будут блокированы


$geoip_path="/usr/local/bin/geoiplookup"; //Путь до GeoIP. Необходим только если известно, что на хосте стоит GeoIP,
//но страна не определяется. Узнать данный путь можно у саппорта хостинга.


#### Дальше не редактировать #########################
error_reporting(E_ALL);
@ignore_user_abort(true);

$c=@mysqli_connect($mysql_host, $mysql_login, $mysql_password);
if(!$c){
  header("Location: ".$reserved_url);
  exit();
}

$c=mysqli_select_db($my_database);
if(!$c){
  header("Location: ".$reserved_url);
  exit();
}

//Чтение настроек Simple tDS
$global_settings=array();
$qu="SELECT * FROM `settings`";
$result=mysql_query($qu); //Читаем все настройки...
while($line=mysql_fetch_array($result)){
  $name=$line['name'];
  $val=$line['value'];
  $global_settings[$name]=$val;
}
//Конец чтения настроек

?>