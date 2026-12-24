<?php

include_once (dirname(__FILE__)."/config.php");
include_once (dirname(__FILE__)."/functions.php");
set_time_limit(900);
error_reporting(E_ERROR);
/**
 * uptimebot.php
 * UP-Time BOT. Запускать через cron один раз в 15 минут.
 */

echo "Wait...<br>\n";
// Выбираем все активные ауты и те что были ранее выключены аптайм ботом
$qu="SELECT id, url, active FROM `outs` WHERE `id` IN(SELECT `oid` FROM `out2s`) AND (`active`='1' OR `upbot_disabled`='1')";
$result=mysql_query($qu);
$ar = parse_url($scripturl);

while($rres=mysql_fetch_array($result))
{
  $id=$rres['id'];
  $url=$rres['url'];
  $is_active=$rres['active'];
  $url = str_replace("&amp;", "&", $url);

  if(stristr($url, "{{tds-") ||
     stristr($url, $ar['host'])) continue; // Не проверяем ауты с макроподстановкой и ауты на себя

  if(checkURL($url) == 1) // Чекаем урлы на доступность
  {
   echo "$url - OK!<br>\n";
   if($is_active == 0) // Раз он ранее был дохлым - включаем, а если не дохлый, то ничего не делаем
    {
     $qup = "UPDATE `outs` SET `active` = '1', `upbot_disabled` = '0' WHERE `id`=$id";
     $resultu = mysql_query($qup);
     if($email != "")
     {
      mail($email, "[UpTime Bot] $scripturl report", "$url - Enabled!", 
      "From: root@localhost\r\n"
            ."Reply-To: noreplay@localhost\r\n"
            ."X-Mailer: PHP/" . phpversion());
     }
    }
  }
  else // Урл дохлый - выключаем аут и ставим признак, что выключил аптайм бот
  {
   echo "$url - ERROR!<br>\n";
   if($is_active != 0) // Раз он ранее не был дохлым - выключаем, а если дохлый был и ранее, то ничего не делаем
    {
     $qup = "UPDATE `outs` SET `active` = '0', `upbot_disabled` = '1' WHERE `id`=$id";
     $resultu = mysql_query($qup);
     if($email != "")
     {
      mail($email, "[UpTime Bot] $scripturl report", "$url - Disabled!", 
      "From: root@localhost\r\n"
            ."Reply-To: noreplay@localhost\r\n"
            ."X-Mailer: PHP/" . phpversion());
     }
    }
  }
}

echo "ALL Checked!<br>\n";

?>