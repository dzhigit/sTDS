<?php
include_once (dirname(__FILE__)."/config.php");
include_once (dirname(__FILE__)."/functions.php");

if($is_ip_access == '1')
{
  $is_denied = true;
  $ip=getip(); //IP-адрес серфера
  $ccc = sizeof($ip_access);
  for($i=0; $i<$ccc; $i++)
  {
   if($ip == $ip_access[$i])
   {
    $is_denied = false;
    break;
   }
  }
 if($is_denied == true)
 {
    header('HTTP/1.1 403 Forbidden');
    die("<h1>403 Forbidden</h1>");
 }
}

include_once (dirname(__FILE__)."/login.php");
include_once (dirname(__FILE__)."/header.php");

$act = @pp('act');
if($act == "ppc_save") // Сохранить кейворды для PPC
{
 $txt = stripslashes(@pp('ppc'));
 $txt = str_replace("\r\n", "\n", $txt);
 $txt = str_replace("\r\n", "\n", $txt);
 $txt = str_replace("\r\n", "\n", $txt);
 $txt = str_replace("\r\n", "\n", $txt);
 $txt = str_replace("\n\n", "\n", $txt);
 $txt = str_replace("\n\n", "\n", $txt);
 $txt = str_replace("\n\n", "\n", $txt);
 $txt = str_replace("\n\n", "\n", $txt);
 wr_file($key_file, $txt);
}

$new_global_settings=@gg('new_global_settings');
$action=@gg('action');
if($action=='edit'){ //Редактирование аута
  foreach($new_global_settings as $key=>$value){
    $qu="UPDATE `settings` SET `value`='$value' WHERE `name`='$key'";
    $result=mysql_query($qu); //Изменяем данные об ауте
  }
  $global_settings=$new_global_settings;
}

$csv_sel="";
if($global_settings['arch_stats_type']=="csv"){
  $csv_sel="SELECTED";
}

$del_sel1="";
$del_sel0="";
if($global_settings['stats_show_del']=="1"){
  $del_sel1="SELECTED";
}
if($global_settings['stats_show_del']=="0"){
  $del_sel0="SELECTED";
}

$sel_sel1="";
$sel_sel0="";
if($global_settings['stats_show_selects']=="1"){
  $sel_sel1="SELECTED";
}
if($global_settings['stats_show_selects']=="0"){
  $sel_sel0="SELECTED";
}

$ua_sel1="";
$ua_sel0="";
if($global_settings['stats_show_ua']=="1"){
  $ua_sel1="SELECTED";
}
if($global_settings['stats_show_ua']=="0"){
  $ua_sel0="SELECTED";
}

$arch_sel1="";
$arch_sel0="";
if($global_settings['stats_do_arch']=="1"){
  $arch_sel1="SELECTED";
}
if($global_settings['stats_do_arch']=="0"){
  $arch_sel0="SELECTED";
}

echo "<h2>Настройки Simple TDS</h2>";
echo "<form action=\"settings.php\" method=\"GET\" enctype=\"text/plain\" name=\"settings_form\">
<fieldset>
<legend>Общее</legend>
<div class=\"settings_item\">
Смещение часового пояса: <input name=\"new_global_settings[time_offset]\" type=\"text\" value=\"{$global_settings['time_offset']}\"/> час. (На сервере сейчас $server_time)
</div>
</fieldset>

<fieldset>
<legend>Архивация статсов</legend>

<div class=\"settings_item\">
Производить архивацию и очистку статистики?:
<select name=\"new_global_settings[stats_do_arch]\" size=\"1\">
  <option value=\"1\" $arch_sel1>Да</option>
  <option value=\"0\" $arch_sel0>Нет</option>
</select>
</div>

<div class=\"settings_item\">
Очищать и архивировать статистику, старше чем: <input name=\"new_global_settings[arch_stats_time]\" type=\"text\" value=\"{$global_settings['arch_stats_time']}\"/> дней.
</div>

<div class=\"settings_item\">
Формат архивной статистики:
<select name=\"new_global_settings[arch_stats_type]\" size=\"1\">
  <option value=\"csv\" $csv_sel>CSV</option>
</select>
</div>
</fieldset>

<fieldset>
<legend>Отображение статсов</legend>
<div class=\"settings_item\">
На страницах статистики выводить по: <input name=\"new_global_settings[stats_num_raws]\" type=\"text\" value=\"{$global_settings['stats_num_raws']}\"/> строк.
</div>

<div class=\"settings_item\">
Отображать в фильтрах для статистики удаленные ауты?:
<select name=\"new_global_settings[stats_show_del]\" size=\"1\">
  <option value=\"1\" $del_sel1>Да</option>
  <option value=\"0\" $del_sel0>Нет</option>
</select>
</div>

<div class=\"settings_item\">
Отображать в фильтрах для статистики выпадающие списки для IP,Referer,Search Query?:
<select name=\"new_global_settings[stats_show_selects]\" size=\"1\">
  <option value=\"1\" $sel_sel1>Да</option>
  <option value=\"0\" $sel_sel0>Нет</option>
</select>
</div>

<div class=\"settings_item\">
Отображать в статистике столбец User Agent?:
<select name=\"new_global_settings[stats_show_ua]\" size=\"1\">
  <option value=\"1\" $ua_sel1>Да</option>
  <option value=\"0\" $ua_sel0>Нет</option>
</select>
</div>
</fieldset>

<fieldset>
<legend>Прочее</legend>
<div class=\"settings_item\">
Время уникальности посетителя (время жизни кукисов): <input name=\"new_global_settings[user_unic_time]\" type=\"text\" value=\"{$global_settings['user_unic_time']}\"/> сек. (1 час=3600 сек. 1 сутки=86400 сек. 1 неделя=604800 сек. 1 месяц=2592000).
</div>
</fieldset>

<input type=\"hidden\" name=\"action\" value=\"edit\"/>
<input type=\"submit\" value=\"Сохранить\"/>

</form>";
?>
<fieldset>
<legend>PPC Keys</legend>
<div class="settings_item">
Кейворды для передачи на партнерку.<br>
Если передался пустой кей, заменить его на случайный из этого набора<br>
ВНИМАНИЕ! Для русских кеев кодировка Windows-1251.
<form name="ppc_key" action="settings.php" method="POST">
<input type="hidden" name="act" value="ppc_save"></input>
<textarea name="ppc" rows=20 cols=100>
<?php 
if(file_exists($key_file))
{
  $f = @file_get_contents($key_file); 
}
else
{
  $f = "";
}
echo $f; 
?>
</textarea><br>
<input type="submit" value="Сохранить кейворды"></input>
</form>
</div>
</fieldset>
<!--Content end-->
</td>
</tr>
<tr>
  <td class="copy" height="30" bgcolor="#585B61">Script author: mizhgan</td>
</tr>
</table>

<br />
</td>
</tr>
</table>